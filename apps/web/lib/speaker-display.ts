const ASSERTIVE_SPEAKER_CONFIDENCE = 0.95;

export function speakerRoleDisplay(
  role: string | null | undefined,
  confidence: number | null | undefined,
) {
  const normalizedRole = normalizeMachineLabel(role);
  const isAssertive = isAssertiveConfidence(confidence);

  if (normalizedRole === "professor" || normalizedRole === "instructor") {
    return "Instructor";
  }

  if (normalizedRole === "likely professor") {
    return isAssertive ? "Instructor" : "Likely instructor";
  }

  if (normalizedRole === "student") return "Student";
  if (!normalizedRole || normalizedRole === "unknown") return "Speaker";

  return titleCase(normalizedRole);
}

export function speakerConfidenceDisplay(confidence: number | null | undefined) {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) return null;
  if (isAssertiveConfidence(confidence)) return null;
  return `${Math.round(confidence * 100)}% confidence`;
}

export function speakerAttributionDisplay({
  confidence,
  label,
  role = "likely_professor",
}: {
  confidence: number | null | undefined;
  label: string | null | undefined;
  role?: string | null | undefined;
}) {
  const roleLabel = speakerRoleDisplay(role, confidence);
  const speakerName = label?.trim();

  if (!speakerName) return roleLabel;
  return `${roleLabel}: ${speakerName}`;
}

export function turnKindDisplay(value: string | null | undefined) {
  switch (normalizeMachineLabel(value)) {
    case "professor speech":
      return "Instruction";
    case "relevant question":
      return "Question";
    case "clarification request":
      return "Clarification";
    case "student answer":
      return "Student answer";
    case "administrative exchange":
      return "Course logistics";
    case "side conversation":
      return "Side conversation";
    case "noise":
      return "Background audio";
    case "uncertain":
    case "":
      return "Unclassified";
    default:
      return titleCase(normalizeMachineLabel(value));
  }
}

export function machineLabelDisplay(value: string | null | undefined) {
  return titleCase(normalizeMachineLabel(value));
}

function isAssertiveConfidence(confidence: number | null | undefined) {
  return (
    typeof confidence === "number" &&
    Number.isFinite(confidence) &&
    confidence >= ASSERTIVE_SPEAKER_CONFIDENCE
  );
}

function normalizeMachineLabel(value: string | null | undefined) {
  return value?.trim().replaceAll("_", " ").replace(/\s+/g, " ").toLowerCase() ?? "";
}

function titleCase(value: string) {
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}
