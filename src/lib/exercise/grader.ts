import { normalizeAnswer, normalizeTokenArray, type NormalizerProfile } from "./normalizer";
import type { ExerciseGradeStatus, ExerciseQuestionType } from "@/types/database";

export type SubmittedAnswer = string | string[];

export interface GradeQuestionInput {
  questionType: ExerciseQuestionType;
  submittedAnswer: SubmittedAnswer;
  acceptedAnswers: readonly string[];
  normalizerProfile: NormalizerProfile;
}

export interface GradeQuestionResult {
  status: ExerciseGradeStatus;
  scoreRatio: number;
  normalizedSubmitted: string | string[];
  matchedAnswer: string | null;
}

function sameMultiset(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const counts = new Map<string, number>();
  for (const item of a) counts.set(item, (counts.get(item) ?? 0) + 1);
  for (const item of b) {
    const next = (counts.get(item) ?? 0) - 1;
    if (next < 0) return false;
    counts.set(item, next);
  }
  return true;
}

/**
 * Deterministic grading for all MVP exercise types (Rule 6: LLM never grades).
 * - `sentence_ordering` grades strictly by explicit token arrays (never whitespace-splits Chinese).
 * - Returns `correct | incorrect | partially_correct`.
 */
export function gradeQuestion(input: GradeQuestionInput): GradeQuestionResult {
  const { questionType, submittedAnswer, acceptedAnswers, normalizerProfile } = input;

  if (questionType === "sentence_ordering") {
    const expectedTokens = normalizeTokenArray(acceptedAnswers, normalizerProfile);
    if (!Array.isArray(submittedAnswer) || expectedTokens.length === 0) {
      return {
        status: "incorrect",
        scoreRatio: 0,
        normalizedSubmitted: Array.isArray(submittedAnswer) ? normalizeTokenArray(submittedAnswer, normalizerProfile) : [],
        matchedAnswer: null,
      };
    }
    const actualTokens = normalizeTokenArray(submittedAnswer, normalizerProfile);
    const exactMatch =
      actualTokens.length === expectedTokens.length &&
      actualTokens.every((tok, idx) => tok === expectedTokens[idx]);
    if (exactMatch) {
      return {
        status: "correct",
        scoreRatio: 1,
        normalizedSubmitted: actualTokens,
        matchedAnswer: acceptedAnswers.join(" "),
      };
    }
    if (sameMultiset(actualTokens, expectedTokens)) {
      let positionalMatches = 0;
      for (let i = 0; i < expectedTokens.length; i++) {
        if (actualTokens[i] === expectedTokens[i]) positionalMatches += 1;
      }
      const ratio = Number((positionalMatches / expectedTokens.length).toFixed(3));
      if (ratio >= 0.5) {
        return {
          status: "partially_correct",
          scoreRatio: ratio,
          normalizedSubmitted: actualTokens,
          matchedAnswer: null,
        };
      }
    }
    return {
      status: "incorrect",
      scoreRatio: 0,
      normalizedSubmitted: actualTokens,
      matchedAnswer: null,
    };
  }

  const rawText = Array.isArray(submittedAnswer) ? submittedAnswer.join(" ") : submittedAnswer;
  const normalizedSubmitted = normalizeAnswer(rawText, normalizerProfile);
  if (!normalizedSubmitted) {
    return { status: "incorrect", scoreRatio: 0, normalizedSubmitted, matchedAnswer: null };
  }

  // S2-13: a writing or speaking task is done or too short, never right or wrong; the model answer sets the length.
  if (questionType === "open_response") {
    const words = (text: string) => normalizeAnswer(text, normalizerProfile).split(" ").length;
    const done = words(rawText) * 2 >= words(acceptedAnswers[0] ?? "");
    return { status: done ? "correct" : "partially_correct", scoreRatio: done ? 1 : 0.5, normalizedSubmitted, matchedAnswer: null };
  }

  for (const candidate of acceptedAnswers) {
    if (normalizeAnswer(candidate, normalizerProfile) === normalizedSubmitted) {
      return {
        status: "correct",
        scoreRatio: 1,
        normalizedSubmitted,
        matchedAnswer: candidate,
      };
    }
  }

  return { status: "incorrect", scoreRatio: 0, normalizedSubmitted, matchedAnswer: null };
}

export interface GradableQuestionItem {
  id: string;
  question_type: ExerciseQuestionType;
  points: number;
  version: number;
}

export interface PrivateAnswerItem {
  question_id: string;
  accepted_answers: string[];
  normalizer_profile: NormalizerProfile;
  static_explanation_vi: string;
  distractor_notes_vi: Record<string, string>;
}

export interface GradedAttemptSummary {
  score: number;
  correctCount: number;
  totalCount: number;
  results: Array<{
    question_id: string;
    question_version: number;
    submitted_answer: SubmittedAnswer;
    grade_status: ExerciseGradeStatus;
    score_ratio: number;
    accepted_answers: string[];
    static_explanation_vi: string;
    distractor_note_vi: string | null;
  }>;
}

/** Deterministic attempt aggregator across a set of questions. */
export function gradeExerciseAttempt(
  questions: readonly GradableQuestionItem[],
  answersByQuestionId: ReadonlyMap<string, PrivateAnswerItem>,
  submittedByQuestionId: ReadonlyMap<string, SubmittedAnswer>,
): GradedAttemptSummary {
  let earnedPoints = 0;
  let totalPoints = 0;
  let correctCount = 0;
  const results: GradedAttemptSummary["results"] = [];

  for (const q of questions) {
    const key = answersByQuestionId.get(q.id);
    const submitted = submittedByQuestionId.get(q.id) ?? (q.question_type === "sentence_ordering" ? [] : "");
    totalPoints += q.points;

    if (!key) {
      results.push({
        question_id: q.id,
        question_version: q.version,
        submitted_answer: submitted,
        grade_status: "incorrect",
        score_ratio: 0,
        accepted_answers: [],
        static_explanation_vi: "",
        distractor_note_vi: null,
      });
      continue;
    }

    const graded = gradeQuestion({
      questionType: q.question_type,
      submittedAnswer: submitted,
      acceptedAnswers: key.accepted_answers,
      normalizerProfile: key.normalizer_profile,
    });
    earnedPoints += q.points * graded.scoreRatio;
    if (graded.status === "correct") correctCount += 1;

    const distractorKey = typeof submitted === "string" ? submitted.trim() : "";
    const distractorNote = distractorKey && key.distractor_notes_vi[distractorKey] ? key.distractor_notes_vi[distractorKey] : null;

    results.push({
      question_id: q.id,
      question_version: q.version,
      submitted_answer: submitted,
      grade_status: graded.status,
      score_ratio: graded.scoreRatio,
      accepted_answers: key.accepted_answers,
      static_explanation_vi: key.static_explanation_vi,
      distractor_note_vi: distractorNote,
    });
  }

  const score = totalPoints > 0 ? Number(((earnedPoints / totalPoints) * 100).toFixed(2)) : 0;
  return { score, correctCount, totalCount: questions.length, results };
}
