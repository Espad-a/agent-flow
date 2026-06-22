import React, { useState, useRef, useEffect } from "react";
import { Mic, Send, Settings, X, ClipboardPaste, Trash2, MessageSquare, Orbit, ShieldCheck, BookOpen, Plus, Database, Tag, Wrench, TableProperties, Phone, PhoneCall, Globe, Zap, Activity, User, Bot, AlertCircle, RefreshCw, Edit3 } from "lucide-react";
import { showSuccess, showError } from "@/utils/toast";
import { AgentVisualizer } from "@/components/AgentVisualizer";
import { generateLLMResponse, generateElevenLabsAudio, saveToMemory, getRelevantMemory, saveCompanyKnowledge, getRelevantCompanyKnowledge, updateCompanyKnowledge } from "@/lib/agent-api";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";

type Message = { role: "user" | "assistant"; content: string };
type Status = "idle" | "listening" | "thinking" | "speaking" | "embedding" | "searching";

const DEFAULT_SYSTEM_MSG = "You are a helpful, friendly customer service agent. Keep your responses concise, conversational, and professional.";
const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";
const BACKEND_URL = "http://localhost:3001";

export default function Index() {
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = localStorage.getItem("test_chat_memory");
    return saved ? JSON.parse(saved) : [];
  });
  
  const [inputValue, setInputValue] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [showSettings, setShowSettings] = useState(false);
  const [activeCallSid, setActiveCallSid] = useState<string | null>(null);
  const [callLogs, setCallLogs] = useState<any[]>([]);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);
  
  // Knowledge Base State
  const [kbCategory, setKbCategory] = useState("");
  const [kbTopic, setKbTopic] = useState("");
  const [kbDetails, setKbDetails] = useState("");
  const [kbItems, setKbItems] = useState<any[]>([]);
  const [editingKbId, setEditingKbId] = useState<string | null>(null);
  
  // AI Settings
  const [aiProvider, setAiProvider] = useState("groq");
  const [aiModel, setAiModel] = useState("llama-3.1-8b-instant");
  const [systemMessage, setSystemMessage] = useState(DEFAULT_SYSTEM_MSG);
  const [aiApiKey, setAiApiKey] = useState("");
  const [deepgramKey, setDeepgramKey] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");
  
  // Twilio Settings
  const [twilioSid, setTwilioSid] = useState("");
  const [twilioToken, setTwilioToken] = useState("");
  const [twilioFrom, setTwilioFrom] = useState("");
  const [publicUrl, setPublicUrl] = useState("");

  // Voice Settings
  const [elApiKey, setElApiKey] = useState("");
  const [elVoiceId, setElVoiceId] = useState(DEFAULT_VOICE_ID);
  
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const monitorEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = (key: string, setter: any, fallback: string = "") => {
      const val = localStorage.getItem(key);
      if (val) setter(val);
      else if (fallback) setter(fallback);
    };
    
    load("test_ai_provider", setAiProvider, "groq");
    load("test_ai_model", setAiModel, "llama-3.1-8b-instant");
    load("test_sys_msg", setSystemMessage, DEFAULT_SYSTEM_MSG);
    load("test_ai_key", setAiApiKey);
    load("test_dg_key", setDeepgramKey);
    load("test_el_key", setElApiKey);
    load("test_el_voice", setElVoiceId, DEFAULT_VOICE_ID);
    load("test_twilio_sid", setTwilioSid);
    load("test_twilio_token", setTwilioToken);
    load("test_twilio_from", setTwilioFrom);
    load("test_public_url", setPublicUrl);

    const savedKeywords = localStorage.getItem("deepgram_keywords");
    if (savedKeywords) setKeywords(JSON.parse(savedKeywords));

    fetchKnowledgeBase();
    fetchCallLogs();
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('call_logs_realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_logs' }, (payload) => {
        setCallLogs((prev) => {
          if (prev.some(log => log.id === payload.new.id)) return prev;
          return [...prev, payload.new];
        });
        setTimeout(() => monitorEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const fetchCallLogs = async () => {
    setIsRefreshingLogs(true);
    try {
      const query = supabase.from("call_logs").select("*").order("created_at", { ascending: true });
      if (activeCallSid) query.eq("call_sid", activeCallSid);
      else query.limit(50);

      const { data, error } = await query;
      if (error) throw error;
      if (data) setCallLogs(data);
    } catch (e) {
      console.error("Failed to fetch logs:", e);
    } finally {
      setIsRefreshingLogs(false);
    }
  };

  const fetchKnowledgeBase = async () => {
    const { data } = await supabase.from("company_knowledge").select("*").order("created_at", { ascending: false });
    if (data) setKbItems(data);
  };

  const saveSettings = () => {
    localStorage.setItem("test_ai_provider", aiProvider);
    localStorage.setItem("test_ai_model", aiModel);
    localStorage.setItem("test_sys_msg", systemMessage);
    localStorage.setItem("test_ai_key", aiApiKey);
    localStorage.setItem("test_dg_key", deepgramKey);
    localStorage.setItem("deepgram_keywords", JSON.stringify(keywords));
    localStorage.setItem("test_el_key", elApiKey);
    localStorage.setItem("test_el_voice", elVoiceId);
    localStorage.setItem("test_twilio_sid", twilioSid.trim());
    localStorage.setItem("test_twilio_token", twilioToken.trim());
    localStorage.setItem("test_twilio_from", twilioFrom.trim());
    localStorage.setItem("test_public_url", publicUrl.trim());
    
    setShowSettings(false);
    showSuccess("Settings saved locally!");
  };

  const detectCurrentUrl = () => {
    const url = window.location.origin;
    setPublicUrl(url);
    showSuccess("URL detected!");
  };

  useEffect(() => {
    localStorage.setItem("test_chat_memory", JSON.stringify(messages));
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const clearMemory = async () => {
    if (confirm("Clear chat memory?")) {
      setMessages([]);
      localStorage.removeItem("test_chat_memory");
      await supabase.from("chat_messages").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      showSuccess("Memory cleared!");
    }
  };

  const deleteKnowledgeItem = async (id: string) => {
    if (confirm("Delete protocol?")) {
      await supabase.from("company_knowledge").delete().eq("id", id);
      fetchKnowledgeBase();
      showSuccess("Deleted");
    }
  };

  const handleEditKnowledge = (item: any) => {
    setEditingKbId(item.id);
    setKbCategory(item.category);
    setKbTopic(item.topic);
    setKbDetails(item.details);
    // Scroll to form
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingKbId(null);
    setKbCategory("");
    setKbTopic("");
    setKbDetails("");
  };

  const handleAddKnowledge = async () => {
    if (!kbCategory.trim() || !kbTopic.trim() || !kbDetails.trim()) {
      showError("Fill all fields.");
      return;
    }
    setStatus("embedding");
    try {
      if (editingKbId) {
        await updateCompanyKnowledge(editingKbId, kbCategory, kbTopic, kbDetails);
        showSuccess("Protocol updated!");
      } else {
        await saveCompanyKnowledge(kbCategory, kbTopic, kbDetails);
        showSuccess("Protocol saved!");
      }
      handleCancelEdit();
      fetchKnowledgeBase();
    } catch (e: any) {
      showError("Failed to save.");
    } finally {
      setStatus("idle");
    }
  };

  const handleProviderChange = (newProvider: string) => {
    setAiProvider(newProvider);
    if (newProvider === "groq") setAiModel("llama-3.1-8b-instant");
    else if (newProvider === "openrouter") setAiModel("google/gemma-3-27b-it");
    else if (newProvider === "openai") setAiModel("gpt-4o-mini");
  };

  const handleAddKeyword = () => {
    if (newKeyword.trim() && !keywords.includes(newKeyword.trim())) {
      setKeywords([...keywords, newKeyword.trim()]);
      setNewKeyword("");
    }
  };

  const handleRemoveKeyword = (kwToRemove: string) => {
    setKeywords(keywords.filter(kw => kw !== kwToRemove));
  };

  const handleTriggerCall = async (phoneNumber: string) => {
    if (!twilioSid || !twilioToken || !twilioFrom || !publicUrl || !deepgramKey) {
      showError("Configure Twilio, Deepgram & Public URL in settings first.");
      setShowSettings(true);
      return;
    }

    try {
      const res = await fetch(`${BACKEND_URL}/api/voice/outbound`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: phoneNumber.trim(),
          twilioSid: twilioSid.trim(),
          twilioToken: twilioToken.trim(),
          twilioFrom: twilioFrom.trim(),
          baseUrl: publicUrl.trim(),
          aiSettings: {
            provider: aiProvider,
            model: aiModel,
            apiKey: aiApiKey,
            deepgramKey: deepgramKey,
            keywords: keywords,
            elApiKey: elApiKey,
            elVoiceId: elVoiceId,
            systemMessage: systemMessage
          }
        })
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to trigger call");
      
      setActiveCallSid(data.callSid);
      setCallLogs([]); 
      showSuccess(`Calling ${phoneNumber}...`);
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleSend = async () => {
    if (!inputValue.trim()) return;
    if (!aiApiKey) {
      showError("Add AI API key in settings.");
      setShowSettings(true);
      return;
    }

    const userText = inputValue;
    const newUserMsg: Message = { role: "user", content: userText };
    const updatedMessages = [...messages, newUserMsg];
    
    setMessages(updatedMessages);
    setInputValue("");
    setStatus("searching");

    try {
      let knowledgeContext = "";
      const kbResults = await getRelevantCompanyKnowledge(userText);
      if (kbResults && kbResults.length > 0) {
        knowledgeContext = "\n\nCOMPANY PROTOCOLS:\n" + kbResults.map((k: any) => `[${k.topic}]: ${k.details}`).join("\n");
      }

      setStatus("thinking");
      const recentWindow = updatedMessages.slice(-3);
      const dynamicSystemMessage = systemMessage + knowledgeContext;

      const replyText = await generateLLMResponse(recentWindow, {
        provider: aiProvider,
        model: aiModel,
        systemMessage: dynamicSystemMessage,
        apiKey: aiApiKey
      });
      
      const newAssistantMsg: Message = { role: "assistant", content: replyText };
      setMessages((prev) => [...prev, newAssistantMsg]);
      
      saveToMemory("user", userText);
      saveToMemory("assistant", replyText);

      if (elApiKey) {
        setStatus("speaking");
        const audioUrl = await generateElevenLabsAudio(replyText, elApiKey, elVoiceId);
        if (audioUrl && audioRef.current) {
          audioRef.current.src = audioUrl;
          audioRef.current.play();
          audioRef.current.onended = () => setStatus("idle");
        } else {
          setStatus("idle");
        }
      } else {
        setStatus("idle");
      }
    } catch (error: any) {
      showError(error.message || "An error occurred");
      setStatus("idle");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col font-sans selection:bg-indigo-100">
      <audio ref={audioRef} className="hidden" />

      <header className="px-6 py-4 flex justify-between items-center bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-indigo-600 text-white rounded-lg flex items-center justify-center shadow-sm">
            <Orbit size={18} />
          </div>
          <h1 className="text-base font-bold text-slate-800 tracking-tight">Agent<span className="font-light">Console</span></h1>
        </div>
        <button 
          onClick={() => setShowSettings(true)}
          className="p-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg transition-all flex items-center gap-2 shadow-sm"
        >
          <Settings size={16} />
          <span className="hidden sm:inline font-medium text-xs">Settings</span>
        </button>
      </header>

      <main className="flex-1 flex flex-col max-w-5xl w-full mx-auto p-4 md:p-6">
        <Tabs defaultValue="agent" className="flex-1 flex flex-col">
          
          <div className="flex justify-center mb-6">
            <TabsList className="flex w-full max-w-3xl bg-slate-100 p-1 rounded-xl overflow-x-auto no-scrollbar">
              <TabsTrigger value="agent" className="flex-1 rounded-lg text-[11px] font-bold py-2">Agent</TabsTrigger>
              <TabsTrigger value="monitor" className="flex-1 rounded-lg text-[11px] font-bold py-2">Monitor</TabsTrigger>
              <TabsTrigger value="tools" className="flex-1 rounded-lg text-[11px] font-bold py-2">Tools</TabsTrigger>
              <TabsTrigger value="kb" className="flex-1 rounded-lg text-[11px] font-bold py-2">Knowledge</TabsTrigger>
              <TabsTrigger value="memory" className="flex-1 rounded-lg text-[11px] font-bold py-2">Memory</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="agent" className="flex-1 flex flex-col items-center justify-center mt-0 outline-none">
            <div className="w-full flex flex-col items-center">
              <div className="w-full flex items-center justify-center py-8">
                <AgentVisualizer status={status === 'embedding' || status === 'searching' ? 'thinking' : status} />
              </div>
              <div className="w-full max-w-2xl mt-4">
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all">
                  <textarea
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a message or ask a question..."
                    className="w-full p-4 bg-transparent outline-none resize-none min-h-[100px] text-slate-700 placeholder:text-slate-400 text-sm"
                    disabled={status !== 'idle'}
                  />
                  <div className="px-4 py-3 flex justify-between items-center bg-slate-50 border-t border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <div className={`w-1.5 h-1.5 rounded-full ${status === 'idle' ? 'bg-green-500' : 'bg-amber-500 animate-pulse'}`} />
                      {status === 'idle' ? "System Ready" : status}
                    </div>
                    <button 
                      onClick={handleSend}
                      disabled={!inputValue.trim() || status !== 'idle'}
                      className="rounded-lg px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold flex items-center gap-2 transition-all text-xs"
                    >
                      Send <Send size={12} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="monitor" className="flex-1 mt-0 outline-none">
            <div className="flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Activity size={16} className="text-indigo-600" />
                  <h2 className="font-bold text-slate-700 text-sm">Live Call Monitor</h2>
                </div>
                <div className="flex items-center gap-2">
                  {activeCallSid && <span className="text-[9px] font-mono text-slate-400 bg-slate-100 px-2 py-1 rounded">SID: {activeCallSid.slice(0,8)}...</span>}
                  <button 
                    onClick={fetchCallLogs}
                    disabled={isRefreshingLogs}
                    className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors disabled:opacity-30"
                  >
                    <RefreshCw size={14} className={isRefreshingLogs ? "animate-spin" : ""} />
                  </button>
                </div>
              </div>
              <div className="p-4 space-y-3 bg-slate-50/30 min-h-[400px] max-h-[600px] overflow-y-auto">
                {callLogs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-slate-400 py-20">
                    <Activity size={32} className="opacity-10 mb-2" />
                    <p className="text-[11px] font-bold uppercase tracking-widest">Waiting for call data...</p>
                  </div>
                ) : (
                  callLogs.map((log, idx) => (
                    <div key={idx} className={`flex flex-col ${log.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[90%] p-3 rounded-xl shadow-sm border text-xs ${
                        log.role === 'user' ? 'bg-white border-indigo-100' : 
                        log.role === 'assistant' ? 'bg-indigo-600 text-white border-transparent' :
                        'bg-slate-100 border-slate-200 text-slate-500 italic'
                      }`}>
                        <p className="leading-relaxed">{log.content}</p>
                      </div>
                      <span className="text-[8px] text-slate-400 mt-1 px-1">{new Date(log.created_at).toLocaleTimeString()}</span>
                    </div>
                  ))
                )}
                <div ref={monitorEndRef} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="tools" className="flex-1 mt-0 outline-none">
            <div className="flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 bg-slate-50">
                <h2 className="font-bold text-slate-700 text-sm flex items-center gap-2"><Wrench size={16} /> Agent Tools</h2>
              </div>
              <div className="p-6 space-y-8">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
                  <h3 className="font-bold text-slate-800 mb-3 text-xs flex items-center gap-2"><PhoneCall size={14} /> Manual Call</h3>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      placeholder="+1234567890" 
                      value={manualPhone}
                      onChange={(e) => setManualPhone(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button 
                      onClick={() => handleTriggerCall(manualPhone)}
                      disabled={!manualPhone.trim()}
                      className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold px-4 py-2 rounded-lg transition-all text-xs"
                    >
                      Call
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="kb" className="flex-1 mt-0 outline-none">
            <div className="flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                <h2 className="font-bold text-slate-700 text-sm flex items-center gap-2"><BookOpen size={16} /> Knowledge Base (Vector Store)</h2>
                <div className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded-full flex items-center gap-1">
                  <Database size={10} /> Semantic Search Enabled
                </div>
              </div>
              <div className="p-6 flex flex-col md:flex-row gap-6">
                <div className="w-full md:w-1/3 space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 sticky top-4">
                    <h3 className="font-bold text-slate-800 text-xs flex items-center justify-between">
                      {editingKbId ? 'Edit Protocol' : 'Add Protocol'}
                      {editingKbId && <button onClick={handleCancelEdit} className="text-slate-400 hover:text-slate-600"><X size={14} /></button>}
                    </h3>
                    <input type="text" placeholder="Category (e.g. Pricing, Support)" value={kbCategory} onChange={(e) => setKbCategory(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-500" />
                    <input type="text" placeholder="Topic (e.g. Refund Policy)" value={kbTopic} onChange={(e) => setKbTopic(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-500" />
                    <textarea placeholder="Detailed instructions for the agent..." value={kbDetails} onChange={(e) => setKbDetails(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-500 min-h-[120px]" />
                    <button onClick={handleAddKnowledge} disabled={status === 'embedding'} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 rounded-lg transition-all text-xs flex items-center justify-center gap-2">
                      {status === 'embedding' ? (
                        <><RefreshCw size={14} className="animate-spin" /> Embedding...</>
                      ) : (
                        editingKbId ? 'Update Protocol' : 'Save Protocol'
                      )}
                    </button>
                    {editingKbId && (
                      <button onClick={handleCancelEdit} className="w-full bg-white border border-slate-200 text-slate-600 font-bold py-2 rounded-lg transition-all text-xs">
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex-1 space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="font-bold text-slate-800 text-xs">Active Protocols ({kbItems.length})</h3>
                    <button onClick={fetchKnowledgeBase} className="text-slate-400 hover:text-indigo-600 transition-colors"><RefreshCw size={14} /></button>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {kbItems.length === 0 ? (
                      <div className="flex flex-col items-center justify-center text-slate-400 py-20 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                        <Database size={32} className="opacity-10 mb-2" />
                        <p className="text-[11px] font-bold uppercase tracking-widest">No protocols found</p>
                      </div>
                    ) : (
                      kbItems.map((item) => (
                        <div key={item.id} className={`bg-white border p-4 rounded-xl shadow-sm group relative transition-all ${editingKbId === item.id ? 'border-indigo-500 ring-2 ring-indigo-500/10' : 'border-slate-200 hover:border-indigo-200'}`}>
                          <div className="absolute top-3 right-3 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-all">
                            <button onClick={() => handleEditKnowledge(item)} className="p-1.5 text-slate-400 hover:text-indigo-600 bg-slate-50 rounded-md"><Edit3 size={14} /></button>
                            <button onClick={() => deleteKnowledgeItem(item.id)} className="p-1.5 text-slate-400 hover:text-red-600 bg-slate-50 rounded-md"><Trash2 size={14} /></button>
                          </div>
                          <div className="flex items-center gap-2 mb-2">
                            <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full uppercase tracking-wider">{item.category}</span>
                            <span className="text-[8px] text-slate-400 font-mono">{item.id.slice(0,8)}</span>
                          </div>
                          <h4 className="font-bold text-sm text-slate-800 mb-2">{item.topic}</h4>
                          <p className="text-[11px] text-slate-500 leading-relaxed whitespace-pre-wrap">{item.details}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="memory" className="flex-1 mt-0 outline-none">
            <div className="flex flex-col bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                <h2 className="font-bold text-slate-700 text-sm flex items-center gap-2"><MessageSquare size={16} /> History</h2>
                {messages.length > 0 && <button onClick={clearMemory} className="text-[10px] font-bold text-red-600 hover:underline">Clear All</button>}
              </div>
              <div className="p-4 space-y-4 bg-slate-50/30 min-h-[300px]">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-slate-400 py-20">
                    <MessageSquare size={32} className="opacity-10 mb-2" />
                    <p className="text-[11px] font-bold uppercase tracking-widest">No history yet</p>
                  </div>
                ) : (
                  messages.map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] p-3 rounded-xl text-xs ${msg.role === 'user' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
                        <p className="leading-relaxed">{msg.content}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
            </div>
          </TabsContent>
          
        </Tabs>
      </main>

      {showSettings && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setShowSettings(false)} className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h2 className="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2"><Settings size={20} /> Configuration</h2>
            
            <div className="space-y-5">
              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">AI Engine</label>
                <div className="grid grid-cols-2 gap-3">
                  <select value={aiProvider} onChange={(e) => handleProviderChange(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none">
                    <option value="groq">Groq</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="openai">OpenAI</option>
                  </select>
                  <input type="text" value={aiModel} onChange={(e) => setAiModel(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none font-mono" />
                </div>
                <input type="password" placeholder="AI API Key" value={aiApiKey} onChange={(e) => setAiApiKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">System Message</label>
                <textarea 
                  value={systemMessage} 
                  onChange={(e) => setSystemMessage(e.target.value)} 
                  placeholder="Define the agent's personality and rules..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none min-h-[80px] resize-none"
                />
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Real-time STT (Deepgram)</label>
                <input type="password" placeholder="Deepgram API Key" value={deepgramKey} onChange={(e) => setDeepgramKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Deepgram Keywords</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add keyword (e.g., AgentFlow)"
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddKeyword()}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    onClick={handleAddKeyword}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-2 rounded-lg transition-all text-xs"
                  >
                    Add
                  </button>
                </div>
                {keywords.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {keywords.map((kw, i) => (
                      <span key={i} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2 py-1 rounded-md text-xs font-medium border border-indigo-100">
                        {kw}
                        <button onClick={() => handleRemoveKeyword(kw)} className="text-indigo-400 hover:text-indigo-600">
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Twilio Credentials</label>
                <div className="grid grid-cols-2 gap-3">
                  <input type="text" placeholder="SID" value={twilioSid} onChange={(e) => setTwilioSid(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
                  <input type="password" placeholder="Token" value={twilioToken} onChange={(e) => setTwilioToken(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
                </div>
                <input type="text" placeholder="Twilio Phone Number" value={twilioFrom} onChange={(e) => setTwilioFrom(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
                <div className="bg-indigo-50 p-3 rounded-lg border border-indigo-100">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-[9px] font-bold text-indigo-600 uppercase">Webhook URL</span>
                    <button onClick={detectCurrentUrl} className="text-[9px] font-bold text-indigo-700 underline">Detect</button>
                  </div>
                  <input type="text" value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} className="w-full bg-white border border-indigo-200 rounded-md px-2 py-1.5 text-[11px] font-mono outline-none" />
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">ElevenLabs (TTS)</label>
                <input type="password" placeholder="ElevenLabs API Key" value={elApiKey} onChange={(e) => setElApiKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none" />
                <input type="text" placeholder="Voice ID" value={elVoiceId} onChange={(e) => setElVoiceId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none font-mono" />
              </div>

              <button onClick={saveSettings} className="w-full bg-slate-900 hover:bg-black text-white font-bold py-3 rounded-xl transition-all text-sm shadow-lg">Save Configuration</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}