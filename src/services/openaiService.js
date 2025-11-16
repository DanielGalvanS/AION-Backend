import OpenAI from "openai";
import "dotenv/config";

const openaiClient = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
});

const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

export async function callResponsesApi({ input, model = DEFAULT_MODEL }) {
    if (!input) {
        throw new Error("El campo 'input' es obligatorio para llamar a OpenAI");
    }

    return openaiClient.responses.create({
        model,
        input,
    });
}

export { DEFAULT_MODEL as OPENAI_DEFAULT_MODEL, openaiClient };


