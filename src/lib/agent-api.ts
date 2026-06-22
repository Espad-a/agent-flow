import { supabase } from "@/integrations/supabase/client";
import { pipeline, env } from "@xenova/transformers";

env.allowLocalModels = false;

const BACKEND_URL = "http://localhost:3001";

interface AISettings {
  provider: string;
  model: string;
  systemMessage: string;
  apiKey: string;
  twilioSid?: string;
  twilioToken?: string;
  twilioFrom?: string;
}

export const generateLLMResponse = async (
  messages: { role: string; content: string }[],
  settings: AISettings
) => {
  const response = await fetch(`${BACKEND_URL}/api/chat/llm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      ...settings,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Failed to generate LLM response");
  }

  const data = await response.json();
  return data.text;
};

export const generateElevenLabsAudio = async (
  text: string,
  apiKey: string,
  voiceId: string
) => {
  if (!apiKey) return null;

  const response = await fetch(`${BACKEND_URL}/api/chat/tts-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, apiKey, voiceId }),
  });

  if (!response.ok) {
    throw new Error("Failed to initialize audio stream");
  }

  const { token } = await response.json();
  return `${BACKEND_URL}/api/chat/tts/${token}`;
};

let embedderPipeline: any = null;

export const generateEmbedding = async (text: string) => {
  if (!embedderPipeline) {
    console.log("Loading AI embedding model into browser memory...");
    embedderPipeline = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  }

  const output = await embedderPipeline(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
};

export const saveToMemory = async (role: string, content: string) => {
  try {
    const embedding = await generateEmbedding(content);
    await supabase.from("chat_messages").insert({ role, content, embedding });
  } catch (e) {
    console.error("Vector DB Save Error:", e);
  }
};

export const getRelevantMemory = async (query: string) => {
  try {
    const query_embedding = await generateEmbedding(query);
    const { data, error } = await supabase.rpc("match_messages", {
      query_embedding,
      match_threshold: 0.5,
      match_count: 5
    });
    if (error) throw error;
    return data;
  } catch (e) {
    console.error("Vector DB Search Error:", e);
    return [];
  }
};

export const saveCompanyKnowledge = async (category: string, topic: string, details: string) => {
  try {
    const textToEmbed = `Category: ${category}\nTopic: ${topic}\nDetails: ${details}`;
    const embedding = await generateEmbedding(textToEmbed);
    
    const { error } = await supabase.from("company_knowledge").insert({ 
      category, 
      topic, 
      details, 
      embedding 
    });
    
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Knowledge Base Save Error:", e);
    throw e;
  }
};

export const updateCompanyKnowledge = async (id: string, category: string, topic: string, details: string) => {
  try {
    const textToEmbed = `Category: ${category}\nTopic: ${topic}\nDetails: ${details}`;
    const embedding = await generateEmbedding(textToEmbed);
    
    const { error } = await supabase.from("company_knowledge").update({ 
      category, 
      topic, 
      details, 
      embedding 
    }).eq('id', id);
    
    if (error) throw error;
    return true;
  } catch (e) {
    console.error("Knowledge Base Update Error:", e);
    throw e;
  }
};

export const getRelevantCompanyKnowledge = async (query: string) => {
  try {
    const query_embedding = await generateEmbedding(query);
    const { data, error } = await supabase.rpc("match_company_knowledge", {
      query_embedding,
      match_threshold: 0.3,
      match_count: 3
    });
    if (error) throw error;
    return data;
  } catch (e) {
    console.error("Knowledge Base Search Error:", e);
    return [];
  }
};