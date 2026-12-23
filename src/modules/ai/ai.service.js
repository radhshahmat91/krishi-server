const Batch = require('../batch/batch.model');
const Crop = require('../crop/crop.model');
const AppError = require('../../utils/AppError');

/**
 * Google Gemini integration. The API key lives only on this server (.env);
 * the client calls POST /api/ai/* and never talks to Gemini directly.
 */
async function callGemini(systemInstruction, userPrompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AppError(503, 'The AI assistant is not configured yet. Add GEMINI_API_KEY to server/.env.');
  }
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const request = (modelName) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        // Gemini 3.x thinking tokens count against maxOutputTokens, so keep
        // thinking low and the ceiling generous or answers come back empty.
        generationConfig: {
          maxOutputTokens: 4096,
          thinkingConfig: { thinkingLevel: 'low' },
        },
      }),
      signal: AbortSignal.timeout(30000),
    });
  let response;
  try {
    response = await request(model);
    // A mistyped GEMINI_MODEL on the host should not kill the assistant:
    // fall back to the default model once when Gemini says "not found".
    if (response.status === 404 && model !== 'gemini-3.8-flash') {
      console.error(`Gemini model "${model}" not found; retrying with gemini-3.8-flash`);
      response = await request('gemini-3.8-flash');
    }
  } catch (err) {
    console.error(`Gemini request error (${model}): ${err.name} ${err.message}`);
    throw new AppError(502, 'Could not reach the AI service. Please try again.');
  }
  if (response.status === 429) {
    throw new AppError(503, 'The AI assistant has reached its free-tier limit for now. Please try again a little later.');
  }
  if (!response.ok) {
    // Log Gemini's own error (status + message, never the key) so host logs
    // show e.g. "API key not valid" instead of a bare 502.
    const detail = await response.text().catch(() => '');
    console.error(`Gemini request failed: ${response.status} ${detail.slice(0, 300)}`);
    throw new AppError(502, 'The AI assistant could not answer right now. Please try again.');
  }
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!text) {
    console.error(`Gemini empty answer (${model}): finishReason=${data?.candidates?.[0]?.finishReason} usage=${JSON.stringify(data?.usageMetadata || {})}`);
    throw new AppError(502, 'The AI assistant returned an empty answer. Please rephrase and try again.');
  }
  return text;
}

async function openBatchContext() {
  const batches = await Batch.find({ status: 'open', availableKg: { $gt: 0 } })
    .sort({ harvestDate: 1 })
    .limit(20)
    .select('title cropName category district harvestDate pricePerKg minOrderKg availableKg deliveryCharge farmName')
    .lean();
  return batches.map((b) => ({
    title: b.title,
    crop: b.cropName,
    category: b.category,
    district: b.district,
    harvestDate: new Date(b.harvestDate).toISOString().slice(0, 10),
    pricePerKgBDT: b.pricePerKg,
    minOrderKg: b.minOrderKg,
    availableKg: b.availableKg,
    deliveryChargeBDT: b.deliveryCharge,
    farm: b.farmName,
  }));
}

/** Buyer feature: Harvest Assistant chatbot grounded in real open batches. */
async function harvestAssistant(question) {
  if (!question || !String(question).trim()) throw new AppError(400, 'Please write a question for the assistant.');
  const [batches, crops] = await Promise.all([
    openBatchContext(),
    Crop.find({ isActive: true }).select('name category season').lean(),
  ]);
  const system =
    'You are the KrishiHaat Harvest Assistant, a friendly farm-produce assistant for a Bangladeshi farm-to-home pre-order platform. ' +
    'Buyers pre-order kilograms of an upcoming harvest and pay online; produce is delivered after the harvest date. ' +
    'Only recommend batches from the live data provided. Mention crop, district, harvest date, price per kg and minimum order when you recommend one. ' +
    'If nothing in the live data matches, say so honestly and suggest the closest alternative. Stay on KrishiHaat topics (crops, harvests, storage, recipes, ordering). ' +
    'Answer in the language the buyer used (English or Bangla). Keep answers short and helpful, use BDT for prices.';
  const prompt =
    `Live open batches (JSON): ${JSON.stringify(batches)}\n` +
    `Active crops (JSON): ${JSON.stringify(crops)}\n\nBuyer question: ${question}`;
  return callGemini(system, prompt);
}

/** Operator feature (second AI feature): batch description writer. */
async function describeBatch({ cropName, district, keywords, farmName }) {
  if (!cropName || !district) throw new AppError(400, 'Crop name and district are required.');
  const system =
    'You write short, honest, attractive harvest batch descriptions for KrishiHaat, a Bangladeshi farm-to-home pre-order platform. ' +
    'Write 90-120 words in warm, simple English. Mention freshness, traceability from the farm, careful packing and delivery after harvest. ' +
    'Do not invent certifications, awards or prices.';
  const prompt = `Crop: ${cropName}\nDistrict: ${district}\nFarm/group: ${farmName || 'our farmer group'}\nKeywords from the farmer: ${keywords || 'fresh, hand-picked, naturally grown'}`;
  return callGemini(system, prompt);
}

/** Operator feature: fair price suggestion grounded in current open batches. */
async function suggestPrice({ cropName, category, district, season }) {
  if (!cropName) throw new AppError(400, 'Crop name is required.');
  const similar = await Batch.find({
    status: 'open',
    $or: [{ cropName: new RegExp(cropName, 'i') }, ...(category ? [{ category }] : [])],
  })
    .select('cropName district pricePerKg harvestDate')
    .limit(15)
    .lean();
  const system =
    'You are a pricing helper for Bangladeshi farmer groups selling on KrishiHaat. Suggest a fair price range per kg in BDT, ' +
    'explain the reasoning in 3-4 short lines using the comparable live batches provided, and remind the farmer that buyers pre-pay so a fair price sells faster. ' +
    'If there are no comparable batches, say the suggestion is a general seasonal estimate.';
  const prompt =
    `Crop: ${cropName}\nCategory: ${category || 'unknown'}\nDistrict: ${district || 'unknown'}\nSeason: ${season || 'current'}\n` +
    `Comparable open batches (JSON): ${JSON.stringify(similar)}`;
  return callGemini(system, prompt);
}

module.exports = { harvestAssistant, describeBatch, suggestPrice };
