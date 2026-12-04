package com.meditrack.service;

import com.meditrack.dto.AiDtos.DiscoverIntent;
import com.meditrack.dto.AiDtos.DiscoverResponse;
import com.meditrack.dto.CommonDtos.DoctorDto;
import com.meditrack.dto.DiagnosticDtos.DiagnosticCentreDto;
import com.meditrack.dto.DiagnosticDtos.DiagnosticTestDto;
import com.meditrack.dto.DiagnosticDtos.TestPriceDto;
import com.meditrack.dto.HospitalDtos.HospitalDto;
import com.meditrack.exception.TooManyRequestsException;
import com.meditrack.model.HospitalType;
import com.meditrack.model.Specialization;
import com.meditrack.repository.SpecializationRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * CareBridge AI discovery assistant (Phase 6).
 *
 * Flow, in order — the model never decides what exists:
 * 1. DETERMINISTIC intent extraction: keyword matching against the real
 *    catalogue vocabularies only (specialization names/stems, catalogue
 *    cities, fee numbers after ৳ / tk / BDT / taka or after under/below,
 *    diagnostic test names and their parenthesised codes, hospital type
 *    and "emergency"). No regex guesswork beyond that.
 * 2. REAL catalogue queries only, through the existing services
 *    (approved hospitals/doctors only; diagnostic prices sorted by
 *    effective price by DiagnosticCatalogService).
 * 3. LLM summary (only when AI_API_KEY is configured, only when there are
 *    results, never for a diagnosis-style query): the prompt is built ONLY
 *    from the retrieved rows and instructs the model to use ONLY those
 *    rows. The structured results always come from step 2, never the model.
 *
 * Guardrails, enforced in code, not just the prompt: never diagnose, never
 * prescribe, never advise changing medication, never present an uncertain
 * interpretation as fact. A diagnosis / symptom / treatment query gets a
 * safe refusal plus a redirect to discovery (with any discovery results
 * that were also parsed). A query with no matches says so honestly with
 * concrete suggestions — never an invented provider.
 *
 * Unconfigured key: the endpoint still works and returns the deterministic
 * catalogue results with aiConfigured=false and a clear message. Never a
 * fake AI response.
 */
@Service
public class AiDiscoveryService {
    public static final String DISCOVERY_SYSTEM_PROMPT = "You are CareBridge AI, a hospital discovery assistant. "
            + "Summarise ONLY the providers and prices given in the user message. "
            + "RULES YOU MUST FOLLOW: "
            + "Do NOT add any provider, fee, schedule, or fact that is not listed. "
            + "Do NOT diagnose any disease or condition. "
            + "Do NOT prescribe, recommend, or suggest any medication, dose, or treatment. "
            + "Do NOT recommend changing, starting, or stopping any medication. "
            + "Do NOT present uncertain information as confirmed fact. "
            + "Write in plain language, at most 5 short sentences, grouping the best matches first. "
            + "If a fee is listed as Fee on request, say so instead of guessing a number.";

    public static final String DIAGNOSIS_REFUSAL = "CareBridge AI can't diagnose or advise on treatment "
            + "— here are specialists you can consult.";

    public static final String UNCONFIGURED_MESSAGE = "AI summary is not configured on this deployment "
            + "— showing plain search results. Set AI_API_KEY on the backend to enable AI summaries.";

    private static final int MAX_RESULTS = 10;
    private static final int DISCOVER_PER_MINUTE_PER_IP = 30;

    /** Phrases / words that mark a query as asking for medical advice. */
    private static final List<String> DIAGNOSIS_PHRASES = List.of(
            "what is wrong", "what's wrong", "diagnos", "symptom",
            "should i take", "should i stop", "should i start",
            "what medicine", "what medication", "which medicine", "which medication",
            "treatment for", "how to treat", "cure for", "is it serious",
            "do i have", "am i ", "i have ", "i am having", "i'm having", "i feel ",
            "prescrib", "dosage", "dose ");
    private static final List<String> SYMPTOM_WORDS = List.of(
            "fever", "headache", "chest pain", "stomach pain", "abdominal pain", "back pain",
            "cough", "sore throat", "rash", "vomit", "nausea", "dizz", "bleed", "swelling",
            "shortness of breath", "breathless", "diarrhoea", "diarrhea", "fatigue",
            "fracture", "injury", "burn", "allergy", "itch");

    private static final Pattern FEE_CURRENCY_FIRST =
            Pattern.compile("(?:\u09F3|tk\\.?|bdt|taka)\\s*([0-9][0-9,]*)", Pattern.CASE_INSENSITIVE);
    private static final Pattern FEE_CURRENCY_LAST =
            Pattern.compile("([0-9][0-9,]*)\\s*(?:\u09F3|tk\\.?|bdt|taka)", Pattern.CASE_INSENSITIVE);
    private static final Pattern FEE_WORD =
            Pattern.compile("(?:under|below|less than|up to|at most|max(?:imum)?)\\s*(?:\u09F3|tk\\.?|bdt|taka)?\\s*([0-9][0-9,]*)",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern TEST_CODE = Pattern.compile("\\(([^)]+)\\)");

    private final SpecializationRepository specializations;
    private final HospitalService hospitalService;
    private final DoctorService doctorService;
    private final DiagnosticCatalogService catalog;
    private final AiChatClient chatClient;
    private final OtpRateLimiter rateLimiter;

    public AiDiscoveryService(SpecializationRepository specializations, HospitalService hospitalService,
                              DoctorService doctorService, DiagnosticCatalogService catalog,
                              AiChatClient chatClient, OtpRateLimiter rateLimiter) {
        this.specializations = specializations;
        this.hospitalService = hospitalService;
        this.doctorService = doctorService;
        this.catalog = catalog;
        this.chatClient = chatClient;
        this.rateLimiter = rateLimiter;
    }

    public DiscoverResponse discover(String query, String clientIp) {
        String ip = clientIp == null || clientIp.isBlank() ? "unknown" : clientIp;
        if (!rateLimiter.tryAcquire("ai-discover:" + ip, DISCOVER_PER_MINUTE_PER_IP, Duration.ofMinutes(1))) {
            throw new TooManyRequestsException("Too many AI searches from this address. Please wait a minute and try again.");
        }
        String q = query == null ? "" : query.trim();
        String lower = q.toLowerCase(Locale.ROOT);
        boolean diagnosis = looksLikeDiagnosis(lower);

        List<Specialization> specs = specializations.findAll();
        List<HospitalDto> allHospitals = hospitalService.list(null, null, null, null);
        List<DiagnosticTestDto> tests = catalog.listTests(null, null);
        List<String> cities = catalogueCities(allHospitals);
        DiscoverIntent intent = parseIntent(lower, specs, cities, tests, diagnosis);

        boolean structured = intent.specializationId() != null || intent.city() != null
                || intent.maxFee() != null || intent.testId() != null
                || intent.hospitalType() != null || intent.emergencyOnly();
        boolean doctorIntent = intent.specializationId() != null || intent.city() != null || intent.maxFee() != null;
        boolean hospitalIntent = intent.city() != null || intent.hospitalType() != null || intent.emergencyOnly();

        List<DoctorDto> doctors;
        if (!structured) {
            doctors = doctorService.search(q, null);
        } else if (doctorIntent) {
            doctors = doctorService.search(null, intent.specializationId(), null, intent.city(), intent.maxFee());
        } else {
            doctors = List.of();
        }
        List<HospitalDto> hospitals;
        if (!structured) {
            hospitals = hospitalService.list(q, null, null, null);
        } else if (hospitalIntent) {
            HospitalType type = intent.hospitalType() != null ? HospitalType.valueOf(intent.hospitalType()) : null;
            hospitals = hospitalService.list(null, intent.city(), null, type);
            if (intent.emergencyOnly()) {
                hospitals = hospitals.stream().filter(HospitalDto::emergency).toList();
            }
        } else {
            hospitals = List.of();
        }
        List<TestPriceDto> prices = intent.testId() != null
                ? catalog.comparePrices(intent.testId()) : List.of();

        doctors = cap(doctors);
        hospitals = cap(hospitals);
        prices = cap(prices);
        boolean hasResults = !doctors.isEmpty() || !hospitals.isEmpty() || !prices.isEmpty();

        String summary = null;
        boolean summaryFailed = false;
        if (chatClient.isConfigured() && hasResults && !diagnosis) {
            try {
                summary = chatClient.chat(DISCOVERY_SYSTEM_PROMPT,
                        buildRowsPrompt(q, doctors, hospitals, prices, intent.testName()));
                if (summary != null) {
                    summary = summary.strip();
                    if (summary.isEmpty()) summary = null;
                    else if (summary.length() > 2000) summary = summary.substring(0, 2000);
                }
            } catch (IllegalStateException e) {
                // Provider unreachable (or key removed mid-flight): fall back
                // to the plain catalogue results, never a fake summary.
                summary = null;
                summaryFailed = true;
            }
        }
        String message = buildMessage(diagnosis, structured, hasResults,
                chatClient.isConfigured(), summaryFailed, intent.maxFee());
        return new DiscoverResponse(q, chatClient.isConfigured(), summary, message,
                diagnosis, intent, doctors, hospitals, prices);
    }

    private String buildMessage(boolean diagnosis, boolean structured, boolean hasResults,
                                boolean aiConfigured, boolean summaryFailed, BigDecimal maxFee) {
        if (diagnosis) {
            String base = DIAGNOSIS_REFUSAL;
            if (!hasResults) {
                base += " No matching providers were found for the search part of your question"
                        + " — try widening the fee, another city, or another specialty.";
            }
            return base;
        }
        if (!hasResults) {
            if (structured) {
                return "No providers match that search. Try widening the fee"
                        + (maxFee != null ? " above \u09F3" + maxFee.stripTrailingZeros().toPlainString() : "")
                        + ", another city, or another specialty — or search by a test name such as CBC.";
            }
            return "No match found — CareBridge could not find a hospital, doctor or diagnostic test"
                    + " matching that search. Try a specialty such as Cardiology, a city such as Dhaka,"
                    + " a fee limit, or a test name such as CBC.";
        }
        if (!aiConfigured) return UNCONFIGURED_MESSAGE;
        if (summaryFailed) return "The AI summary could not be generated right now — showing plain search results.";
        return "Here are the matching providers from the CareBridge catalogue.";
    }

    /** The LLM prompt: ONLY the retrieved rows, nothing else. */
    private String buildRowsPrompt(String q, List<DoctorDto> doctors, List<HospitalDto> hospitals,
                                   List<TestPriceDto> prices, String testName) {
        StringBuilder sb = new StringBuilder();
        sb.append("Patient question: ").append(q).append("\n\n");
        sb.append("Use ONLY the providers and prices below. Do not add any provider, fee, schedule, ")
                .append("or fact that is not listed. Do not diagnose, prescribe, or advise on treatment.\n\nDoctors:\n");
        if (doctors.isEmpty()) {
            sb.append("(none)\n");
        } else {
            for (DoctorDto d : doctors) {
                sb.append("- ").append(d.fullName()).append(" — ").append(d.specialization()).append(" — fee ")
                        .append(d.consultationFee() == null ? "Fee on request" : "\u09F3" + d.consultationFee())
                        .append(" — ").append(d.experienceYears()).append(" years experience\n");
            }
        }
        sb.append("\nHospitals:\n");
        if (hospitals.isEmpty()) {
            sb.append("(none)\n");
        } else {
            for (HospitalDto h : hospitals) {
                sb.append("- ").append(h.name()).append(" — ").append(h.city() == null ? "" : h.city())
                        .append(" — ").append(h.type())
                        .append(" — Emergency: ").append(h.emergency() ? "yes" : "no")
                        .append(" — Verified: ").append(h.verified() ? "yes" : "no")
                        .append(" — Sample: ").append(h.isSample() ? "yes" : "no").append("\n");
            }
        }
        sb.append("\nTest prices:\n");
        if (prices.isEmpty()) {
            sb.append("(none)\n");
        } else {
            for (TestPriceDto p : prices) {
                sb.append("- ").append(testName == null ? "Diagnostic test" : testName)
                        .append(" at ").append(p.centreName()).append(" — ")
                        .append(p.centreCity() == null ? "" : p.centreCity())
                        .append(" — \u09F3").append(p.effectivePrice())
                        .append(" (list \u09F3").append(p.price()).append(")\n");
            }
        }
        sb.append("\nWrite at most 5 short sentences in plain language, grouping the best matches first.");
        return sb.toString();
    }

    private DiscoverIntent parseIntent(String lower, List<Specialization> specs, List<String> cities,
                                       List<DiagnosticTestDto> tests, boolean diagnosis) {
        Long specId = null;
        String specName = null;
        for (Specialization s : specs) {
            String name = s.getName().toLowerCase(Locale.ROOT);
            if (lower.contains(name) || lower.contains(specStem(s.getName()))) {
                specId = s.getId();
                specName = s.getName();
                break;
            }
        }
        String city = null;
        for (String c : cities) {
            if (lower.contains(c.toLowerCase(Locale.ROOT))) {
                city = c;
                break;
            }
        }
        BigDecimal maxFee = parseFee(lower);
        Long testId = null;
        String testName = null;
        for (DiagnosticTestDto t : tests) {
            String name = t.name().toLowerCase(Locale.ROOT);
            boolean matched = lower.contains(name);
            if (!matched) {
                Matcher code = TEST_CODE.matcher(t.name());
                while (code.find()) {
                    if (lower.contains(code.group(1).toLowerCase(Locale.ROOT))) {
                        matched = true;
                        break;
                    }
                }
            }
            if (matched) {
                testId = t.id();
                testName = t.name();
                break;
            }
        }
        String type = null;
        if (lower.contains("diagnostic centre") || lower.contains("diagnostic center")) {
            type = HospitalType.DIAGNOSTIC_CENTRE.name();
        } else if (lower.contains("hospital")) {
            type = HospitalType.HOSPITAL.name();
        }
        boolean emergency = lower.contains("emergency");
        return new DiscoverIntent(specName, specId, city, maxFee, testName, testId, type, emergency, diagnosis);
    }

    /**
     * Specialization stem so "cardiologist" matches Cardiology, "oncologist"
     * matches Oncology, "pediatrician" matches Pediatrics and "orthopedic"
     * matches Orthopedics. The stem is the name minus its final letter for
     * -ology / -iatrics / -ics names (cardiolog, pediatric, orthopedic).
     */
    static String specStem(String name) {
        String n = name.toLowerCase(Locale.ROOT).trim();
        if (n.endsWith("ology") || n.endsWith("iatrics") || n.endsWith("ics")) {
            return n.substring(0, n.length() - 1);
        }
        return n;
    }

    /** Smallest fee number in the query (currency-marked or after under/below/...), or null. */
    private BigDecimal parseFee(String lower) {
        BigDecimal min = null;
        for (Pattern p : List.of(FEE_CURRENCY_FIRST, FEE_CURRENCY_LAST, FEE_WORD)) {
            Matcher m = p.matcher(lower);
            while (m.find()) {
                try {
                    BigDecimal value = new BigDecimal(m.group(1).replace(",", ""))
                            .setScale(2, RoundingMode.HALF_UP);
                    if (min == null || value.compareTo(min) < 0) min = value;
                } catch (NumberFormatException ignored) {
                    // A matched group that is not a number is ignored.
                }
            }
        }
        return min;
    }

    private boolean looksLikeDiagnosis(String lower) {
        for (String phrase : DIAGNOSIS_PHRASES) {
            if (lower.contains(phrase)) return true;
        }
        for (String word : SYMPTOM_WORDS) {
            if (lower.contains(word)) return true;
        }
        return false;
    }

    private List<String> catalogueCities(List<HospitalDto> hospitals) {
        List<String> cities = new ArrayList<>();
        for (HospitalDto h : hospitals) {
            if (h.city() != null && !h.city().isBlank() && !cities.contains(h.city())) cities.add(h.city());
        }
        for (DiagnosticCentreDto c : catalog.listCentres(null)) {
            if (c.city() != null && !c.city().isBlank() && !cities.contains(c.city())) cities.add(c.city());
        }
        return cities;
    }

    private <T> List<T> cap(List<T> list) {
        return list.size() > MAX_RESULTS ? new ArrayList<>(list.subList(0, MAX_RESULTS)) : list;
    }
}
