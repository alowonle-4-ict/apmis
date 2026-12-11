import assert from "node:assert/strict";
import test from "node:test";
import { findSimilar, stem, tokenize, type ProposalText } from "../src/similarity/similarity";

const malaria: ProposalText = {
  title: "Machine learning prediction of malaria outbreaks in Lagos State",
  researchAim: "To predict malaria outbreaks from rainfall, temperature and hospital admission records.",
  problemStatement: "Malaria outbreaks are detected late because surveillance relies on manual weekly reports from clinics.",
  generalObjective: "Build and evaluate a forecasting model for malaria incidence.",
  specificObjectives: ["Collect climate and clinic data", "Train gradient boosting and LSTM models", "Compare forecast accuracy"]
};
const reworded: ProposalText = {
  title: "Predicting malaria outbreak in Lagos using machine learning",
  researchAim: "Forecast outbreaks of malaria using temperature, rainfall and admissions data from hospitals.",
  problemStatement: "Clinic surveillance of malaria depends on slow manual reporting, so outbreaks are found late.",
  generalObjective: "Develop a model that forecasts malaria incidence."
};
const sameTopicDifferentAngle: ProposalText = {
  title: "Community awareness of malaria prevention among pregnant women in Ibadan",
  researchAim: "To measure knowledge of bed-net use and antenatal prophylaxis among pregnant women.",
  problemStatement: "Uptake of insecticide-treated nets remains low despite free distribution."
};
const unrelated: ProposalText = {
  title: "Corrosion resistance of reinforced concrete bridges in coastal environments",
  researchAim: "To quantify chloride ingress in bridge decks near the Atlantic coast.",
  problemStatement: "Coastal bridges deteriorate faster than design life predicts."
};
const candidates = [
  { id: "same", text: malaria, meta: {} },
  { id: "reworded", text: reworded, meta: {} },
  { id: "angle", text: sameTopicDifferentAngle, meta: {} },
  { id: "unrelated", text: unrelated, meta: {} }
];

test("tokenizer normalises case, accents, stopwords and simple suffixes", () => {
  assert.deepEqual(tokenize("The Prédiction of Outbreaks, using 2024 data!"), ["prediction", "outbreak", "data"]);
  assert.equal(stem("forecasting"), "forecast");
  assert.equal(stem("studies"), "study");
});

test("identical proposals score as near duplicates", () => {
  const [top] = findSimilar(malaria, candidates);
  assert.equal(top.id, "same");
  assert.ok(top.score > 0.99, `score ${top.score}`);
});

test("reworded proposals on the same topic rank above different angles and unrelated work", () => {
  const scores = Object.fromEntries(findSimilar(reworded, candidates.filter((item) => item.id !== "reworded"), { minScore: 0 }).map((match) => [match.id, match.score]));
  assert.ok(scores.same > 0.45, `reworded vs original ${scores.same}`);
  assert.ok(scores.same > scores.angle + 0.2, `original ${scores.same} vs angle ${scores.angle}`);
  assert.ok((scores.unrelated ?? 0) < 0.05, `unrelated ${scores.unrelated}`);
});

test("results respect minimum score and limit and expose shared terms", () => {
  const matches = findSimilar(malaria, candidates, { minScore: 0.3, limit: 1 });
  assert.equal(matches.length, 1);
  assert.ok(matches[0].sharedTerms.includes("malaria"));
  assert.deepEqual(findSimilar(malaria, []), []);
});
