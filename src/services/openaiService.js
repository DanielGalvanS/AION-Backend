import OpenAI from "openai";
import "dotenv/config";

const openaiClient = new OpenAI({
	apiKey: process.env.OPENAI_API_KEY
});

const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

export async function callResponsesApi({ input, model = DEFAULT_MODEL }) {
	if (!input) {
		throw new Error("El campo 'input' es obligatorio para llamar a OpenAI");
	}

	const normalizedInput = Array.isArray(input)
		? input
		: [
			{
				role: "user",
				content: [{ type: "input_text", text: input }]
			}
		];

	const payload = {
		model,
		input: normalizedInput
	};

	return openaiClient.responses.create(payload);
}

export { DEFAULT_MODEL as OPENAI_DEFAULT_MODEL, openaiClient };