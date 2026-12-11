/**
 * Lightweight duplicate/overlap detection for project proposals.
 * Scores combine TF-IDF cosine similarity of the full proposal text with
 * similarity of the titles, so that near-identical topics are flagged even
 * when the supporting text is reworded. Scores are in [0, 1].
 */

export type ProposalText = {
  title: string;
  researchAim?: string | null;
  problemStatement?: string | null;
  generalObjective?: string | null;
  specificObjectives?: string[] | null;
};

export type Candidate<T> = { id: string; text: ProposalText; meta: T };
export type SimilarityMatch<T> = { id: string; score: number; titleScore: number; contentScore: number; sharedTerms: string[]; meta: T };

const STOPWORDS = new Set((
  "a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your " +
  "study research project using use used based towards toward via within among case effect effects impact role analysis assessment evaluation investigation approach development design implementation system systems application applications new improved"
).split(/\s+/).filter(Boolean));

const SUFFIXES = ["ational", "ization", "fulness", "ousness", "iveness", "ations", "ation", "ments", "ment", "ness", "ities", "ity", "ings", "ing", "ies", "ied", "ers", "er", "ed", "es", "ly", "s"];

export function stem(word: string): string {
  for (const suffix of SUFFIXES) {
    if (word.length - suffix.length >= 4 && word.endsWith(suffix)) {
      const base = word.slice(0, -suffix.length);
      return suffix === "ies" || suffix === "ied" ? `${base}y` : base;
    }
  }
  return word;
}

export function tokenize(text: string): string[] {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").split(" ")
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token) && !/^\d+$/.test(token))
    .map(stem);
}

function fullText(text: ProposalText): string {
  // Title is repeated so it carries more weight than a single sentence of body text.
  return [text.title, text.title, text.researchAim, text.problemStatement, text.generalObjective, ...(text.specificObjectives ?? [])].filter(Boolean).join(" ");
}

function termCounts(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  // Word bigrams capture phrases such as "malaria prediction" vs. two unrelated words.
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const bigram = `${tokens[index]}_${tokens[index + 1]}`;
    counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
  }
  return counts;
}

function vectorize(counts: Map<string, number>, idf: Map<string, number>): Map<string, number> {
  const vector = new Map<string, number>();
  let norm = 0;
  for (const [term, count] of counts) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1);
    vector.set(term, weight);
    norm += weight * weight;
  }
  norm = Math.sqrt(norm) || 1;
  for (const [term, weight] of vector) vector.set(term, weight / norm);
  return vector;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of small) dot += weight * (large.get(term) ?? 0);
  return Math.max(0, Math.min(1, dot));
}

function buildIdf(documents: Array<Map<string, number>>): Map<string, number> {
  const frequency = new Map<string, number>();
  for (const document of documents) for (const term of document.keys()) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  const total = documents.length;
  const idf = new Map<string, number>();
  for (const [term, count] of frequency) idf.set(term, Math.log((1 + total) / (1 + count)) + 1);
  return idf;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

export function findSimilar<T>(query: ProposalText, candidates: Array<Candidate<T>>, options: { limit?: number; minScore?: number } = {}): Array<SimilarityMatch<T>> {
  const { limit = 10, minScore = 0.2 } = options;
  if (!candidates.length) return [];
  const queryFull = termCounts(tokenize(fullText(query)));
  const queryTitle = termCounts(tokenize(query.title));
  const candidateFull = candidates.map((candidate) => termCounts(tokenize(fullText(candidate.text))));
  const candidateTitle = candidates.map((candidate) => termCounts(tokenize(candidate.text.title)));
  const fullIdf = buildIdf([queryFull, ...candidateFull]);
  const titleIdf = buildIdf([queryTitle, ...candidateTitle]);
  const queryFullVector = vectorize(queryFull, fullIdf);
  const queryTitleVector = vectorize(queryTitle, titleIdf);

  return candidates.map((candidate, index) => {
    const contentVector = vectorize(candidateFull[index], fullIdf);
    const contentScore = cosine(queryFullVector, contentVector);
    const titleScore = queryTitle.size && candidateTitle[index].size ? cosine(queryTitleVector, vectorize(candidateTitle[index], titleIdf)) : 0;
    const score = Math.max(contentScore, 0.6 * contentScore + 0.4 * titleScore);
    const sharedTerms = [...queryFullVector.entries()].filter(([term]) => !term.includes("_") && contentVector.has(term))
      .sort((left, right) => (right[1] * (contentVector.get(right[0]) ?? 0)) - (left[1] * (contentVector.get(left[0]) ?? 0)))
      .slice(0, 8).map(([term]) => term);
    return { id: candidate.id, score: round(score), titleScore: round(titleScore), contentScore: round(contentScore), sharedTerms, meta: candidate.meta };
  }).filter((match) => match.score >= minScore).sort((left, right) => right.score - left.score).slice(0, limit);
}
