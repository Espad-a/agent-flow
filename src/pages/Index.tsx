import React, { useState, useRef, useEffect, useCallback } from "react";
import { 
  Settings, X, Trash2, Zap, ShieldCheck, BookOpen, Database, 
  Phone, PhoneCall, Activity, RefreshCw, Edit3, UploadCloud, 
  Loader2, LayoutDashboard, Copy, CheckCircle2, ChevronRight,
  User, Bot, Globe, Mic, Play, Pause, Download, CheckSquare, Square, ClipboardList,
  History, Radio, ChevronDown, ChevronUp, Users, FileUp,
  PlayCircle, StopCircle, AlertTriangle, Building2, PhoneOff
} from "lucide-react";
import { showSuccess, showError } from "@/utils/toast";
import { saveCompanyKnowledge, updateCompanyKnowledge } from "@/lib/agent-api";
import { supabase } from "@/integrations/supabase/client";
import Papa from "papaparse";
import { LiveMonitor } from "@/components/LiveMonitor";

const DEFAULT_SYSTEM_MSG = "You are a helpful, friendly customer service agent. Keep your responses concise, conversational, and professional.";
const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";
const BACKEND_URL = "http://localhost:3001";

type CallStatus = 'calling' | 'live' | 'ended' | 'failed';

type Lead = {
  id: string;
  name: string;
  phone: string;
  category: string;
  status: 'not_called' | 'called' | 'failed' | 'no_answer';
  callSid?: string;
  failReason?: string;
  metadata?: Record<string, string>;
};

type ActiveCall = {
  callSid: string;
  name: string;
  phone: string;
  status: CallStatus;
};

export default function Index() {
  const [activePage, setActivePage] = useState<'dashboard' | 'leads' | 'monitor' | 'calls' | 'kb' | 'recordings' | 'settings'>('dashboard');
  const [monitorTab, setMonitorTab] = useState<'live' | 'history'>('live');

  const [taskPhone, setTaskPhone] = useState("");
  const [taskContext, setTaskContext] = useState("");
  const [taskGreeting, setTaskGreeting] = useState("");

  const [activeCallSid, setActiveCallSid] = useState<string | null>(null);
  const [liveLogs, setLiveLogs] = useState<any[]>([]);
  const [allLogs, setAllLogs] = useState<any[]>([]);
  const [isRefreshingLogs, setIsRefreshingLogs] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [selectedHistoryCall, setSelectedHistoryCall] = useState<string | null>(null);
  const [expandedNumbers, setExpandedNumbers] = useState<Set<string>>(new Set());

  const [callTasks, setCallTasks] = useState<any[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [isClearingTasks, setIsClearingTasks] = useState(false);
  const [callContacts, setCallContacts] = useState<Map<string, { name: string; phone: string }>>(new Map());
  const [isDeletingCallSid, setIsDeletingCallSid] = useState<string | null>(null);
  const [isClearingHistory, setIsClearingHistory] = useState(false);

  const [callStatuses, setCallStatuses] = useState<Map<string, CallStatus>>(new Map());
  const [activeCampaignCalls, setActiveCampaignCalls] = useState<Map<string, ActiveCall>>(new Map());

  const [leads, setLeads] = useState<Lead[]>(() => {
    const saved = localStorage.getItem("agentflow_leads");
    return saved ? JSON.parse(saved) : [];
  });
  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const [leadFilter, setLeadFilter] = useState<'all' | 'not_called' | 'called'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchProgress, setDispatchProgress] = useState<{ current: number; total: number; currentName: string } | null>(null);
  const [isCampaignRunning, setIsCampaignRunning] = useState(false);
  const campaignAbortRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [kbCategory, setKbCategory] = useState("");
  const [kbTopic, setKbTopic] = useState("");
  const [kbDetails, setKbDetails] = useState("");
  const [kbItems, setKbItems] = useState<any[]>([]);
  const [editingKbId, setEditingKbId] = useState<string | null>(null);
  const [isKbSaving, setIsKbSaving] = useState(false);

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkInput, setBulkInput] = useState('');
  const [bulkProgress, setBulkProgress] = useState<{current: number, total: number, status: string} | null>(null);
  
  const [recordings, setRecordings] = useState<any[]>([]);
  const [isFetchingRecordings, setIsFetchingRecordings] = useState(false);
  const [playingRecordingSid, setPlayingRecordingSid] = useState<string | null>(null);
  const [deletingRecordingSid, setDeletingRecordingSid] = useState<string | null>(null);
  const [isClearingRecordings, setIsClearingRecordings] = useState(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const [agentPersona, setAgentPersona] = useState("");
  const [firstMessage, setFirstMessage] = useState("");
  const [aiProvider, setAiProvider] = useState("groq");
  const [aiModel, setAiModel] = useState("llama-3.1-8b-instant");
  const [systemMessage, setSystemMessage] = useState(DEFAULT_SYSTEM_MSG);
  const [aiApiKey, setAiApiKey] = useState("");
  const [deepgramKey, setDeepgramKey] = useState("");
  const [groqExtractorKey, setGroqExtractorKey] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");
  const [intentCorrectorEnabled, setIntentCorrectorEnabled] = useState(false);
  const [twilioSid, setTwilioSid] = useState("");
  const [twilioToken, setTwilioToken] = useState("");
  const [twilioFrom, setTwilioFrom] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [elApiKey, setElApiKey] = useState("");
  const [elVoiceId, setElVoiceId] = useState(DEFAULT_VOICE_ID);
  
  const liveEndRef = useRef<HTMLDivElement>(null);
  const historyEndRef = useRef<HTMLDivElement>(null);

  const activeCallSidRef = useRef<string | null>(null);
  useEffect(() => {
    activeCallSidRef.current = activeCallSid;
  }, [activeCallSid]);

  const uniqueCategories = ['All', ...Array.from(new Set(leads.map(l => l.category).filter(Boolean)))];

  useEffect(() => {
    localStorage.setItem("agentflow_leads", JSON.stringify(leads));
  }, [leads]);

  useEffect(() => {
    const load = (key: string, setter: any, fallback: string = "") => {
      const val = localStorage.getItem(key);
      if (val) setter(val);
      else if (fallback) setter(fallback);
    };
    load("test_agent_persona", setAgentPersona);
    load("test_first_message", setFirstMessage, "Hello! How can I help you today?");
    load("test_ai_provider", setAiProvider, "groq");
    load("test_ai_model", setAiModel, "llama-3.1-8b-instant");
    load("test_sys_msg", setSystemMessage, DEFAULT_SYSTEM_MSG);
    load("test_ai_key", setAiApiKey);
    load("test_dg_key", setDeepgramKey);
    load("test_groq_extractor_key", setGroqExtractorKey);
    load("test_el_key", setElApiKey);
    load("test_el_voice", setElVoiceId, DEFAULT_VOICE_ID);
    load("test_twilio_sid", setTwilioSid);
    load("test_twilio_token", setTwilioToken);
    load("test_twilio_from", setTwilioFrom);
    load("test_public_url", setPublicUrl);
    const icStr = localStorage.getItem("test_intent_corrector");
    if (icStr) setIntentCorrectorEnabled(icStr === "true");
    const savedKeywords = localStorage.getItem("deepgram_keywords");
    if (savedKeywords) setKeywords(JSON.parse(savedKeywords));
    fetchKnowledgeBase();
    fetchAllLogs();
    fetchCallTasks();
  }, []);

  useEffect(() => {
    const logsChannel = supabase
      .channel('call_logs_realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_logs' }, (payload) => {
        const newLog = payload.new;
        const sid: string = newLog.call_sid;

        setAllLogs((prev) => {
          if (prev.some(l => l.id === newLog.id)) return prev;
          return [...prev, newLog];
        });

        setLiveLogs((prev) => {
          if (activeCallSidRef.current && newLog.call_sid !== activeCallSidRef.current) return prev;
          if (!activeCallSidRef.current) return prev;
          if (prev.some(l => l.id === newLog.id)) return prev;
          return [...prev, newLog];
        });

        setTimeout(() => liveEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);

        if (sid) {
          setCallStatuses(prev => {
            const next = new Map(prev);
            if (newLog.role === 'system' && typeof newLog.content === 'string') {
              if (newLog.content.includes('Call ended by agent')) next.set(sid, 'ended');
              else if (newLog.content.includes('Call initiated to')) next.set(sid, 'calling');
            } else if (newLog.role === 'user' || newLog.role === 'assistant') {
              next.set(sid, 'live');
            }
            return next;
          });

          setActiveCampaignCalls(prev => {
            if (!prev.has(sid)) return prev;
            const next = new Map(prev);
            const call = { ...next.get(sid)! };
            if (newLog.role === 'system' && typeof newLog.content === 'string') {
              if (newLog.content.includes('Call ended by agent')) call.status = 'ended';
            } else if (newLog.role === 'user' || newLog.role === 'assistant') {
              call.status = 'live';
            }
            next.set(sid, call);
            return next;
          });
        }
      })
      .subscribe();

    const tasksChannel = supabase
      .channel('call_tasks_realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_tasks' }, (payload) => {
        setCallTasks((prev) => {
          if (prev.some(t => t.id === payload.new.id)) return prev;
          return [payload.new, ...prev];
        });
      })
      .subscribe();

    return () => { 
      supabase.removeChannel(logsChannel);
      supabase.removeChannel(tasksChannel);
    };
  }, []);

  const fetchAllLogs = async () => {
    setIsRefreshingLogs(true);
    try {
      const [logsResult, contactsResult] = await Promise.all([
        supabase.from("call_logs").select("*").order("created_at", { ascending: true }),
        supabase.from("call_contacts").select("*"),
      ]);
      if (logsResult.error) throw logsResult.error;
      if (logsResult.data) setAllLogs(logsResult.data);
      if (contactsResult.data) {
        const map = new Map<string, { name: string; phone: string }>();
        contactsResult.data.forEach((c: any) => map.set(c.call_sid, { name: c.name, phone: c.phone }));
        setCallContacts(map);
      }
    } catch (e) {
      console.error("Failed to fetch logs:", e);
    } finally {
      setIsRefreshingLogs(false);
    }
  };

  const saveCallContact = async (callSid: string, name: string, phone: string) => {
    await supabase.from("call_contacts").upsert({ call_sid: callSid, name, phone }, { onConflict: 'call_sid' });
    setCallContacts(prev => new Map(prev).set(callSid, { name, phone }));
  };

  const deleteCallHistory = async (callSid: string) => {
    if (!confirm("Delete this call's transcript? This cannot be undone.")) return;
    setIsDeletingCallSid(callSid);
    try {
      await Promise.all([
        supabase.from("call_logs").delete().eq("call_sid", callSid),
        supabase.from("call_contacts").delete().eq("call_sid", callSid),
      ]);
      setAllLogs(prev => prev.filter(l => l.call_sid !== callSid));
      setCallContacts(prev => { const next = new Map(prev); next.delete(callSid); return next; });
      if (selectedHistoryCall === callSid) setSelectedHistoryCall(null);
      showSuccess("Call history deleted.");
    } catch (e: any) {
      showError("Failed to delete call history.");
    } finally {
      setIsDeletingCallSid(null);
    }
  };

  const clearAllHistory = async () => {
    if (!confirm("Delete ALL call history? This cannot be undone.")) return;
    setIsClearingHistory(true);
    try {
      await Promise.all([
        supabase.from("call_logs").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("call_contacts").delete().neq("call_sid", ""),
      ]);
      setAllLogs([]);
      setCallContacts(new Map());
      setSelectedHistoryCall(null);
      showSuccess("All call history cleared.");
    } catch (e: any) {
      showError("Failed to clear history.");
    } finally {
      setIsClearingHistory(false);
    }
  };

  const clearLiveMonitor = () => {
    setLiveLogs([]);
    setActiveCallSid(null);
    showSuccess("Live monitor cleared.");
  };

  const handleHangup = async () => {
    if (!activeCallSid) return;
    await fetch(`${BACKEND_URL}/api/hangup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callSid: activeCallSid })
    });
    showSuccess('Call ended.');
    setActiveCallSid(null);
    setLiveLogs([]);
  };

  const handleHangupCall = async (callSid: string) => {
    await fetch(`${BACKEND_URL}/api/hangup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callSid })
    });
    showSuccess('Call ended.');
    setActiveCampaignCalls(prev => {
      const next = new Map(prev);
      const call = next.get(callSid);
      if (call) next.set(callSid, { ...call, status: 'ended' });
      return next;
    });
    setCallStatuses(prev => {
      const next = new Map(prev);
      next.set(callSid, 'ended');
      return next;
    });
    if (callSid === activeCallSidRef.current) {
      setActiveCallSid(null);
      setLiveLogs([]);
    }
  };

  const callsBySid = new Map<string, { sid: string; logs: any[]; startTime: string; type: string; toNumber: string; businessName: string; contactName: string; contactPhone: string }>();
  allLogs.forEach(log => {
    if (!log.call_sid) return;
    if (!callsBySid.has(log.call_sid)) {
      const isOutbound = log.role === 'system' && log.content?.includes('Call initiated to');
      const toNumber = isOutbound ? (log.content?.replace(/^Call initiated to /, '').split(' — ')[0] || 'Unknown') : 'Inbound';
      const businessName = isOutbound && log.content?.includes(' — ') ? log.content.split(' — ')[1] || '' : '';
      const contact = callContacts.get(log.call_sid);
      callsBySid.set(log.call_sid, {
        sid: log.call_sid,
        logs: [],
        startTime: log.created_at,
        type: isOutbound ? 'Outbound' : 'Inbound',
        toNumber,
        businessName,
        contactName: contact?.name || businessName || '',
        contactPhone: contact?.phone || toNumber,
      });
    }
    callsBySid.get(log.call_sid)!.logs.push(log);
  });

  // Group by contact name+phone (falling back to number) so each person has one history entry
  const callsByContact = new Map<string, (typeof callsBySid extends Map<any, infer V> ? V : never)[]>();
  callsBySid.forEach(call => {
    const key = call.contactName && call.contactPhone ? `${call.contactName}|||${call.contactPhone}` : call.toNumber;
    if (!callsByContact.has(key)) callsByContact.set(key, []);
    callsByContact.get(key)!.push(call as any);
  });
  callsByContact.forEach(calls => calls.sort((a: any, b: any) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));

  const fetchCallTasks = async () => {
    setIsLoadingTasks(true);
    try {
      const { data, error } = await supabase
        .from("call_tasks")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) setCallTasks(data);
    } catch (e) {
      console.error("Failed to fetch tasks:", e);
    } finally {
      setIsLoadingTasks(false);
    }
  };

  const clearAllTasks = async () => {
    if (!confirm("Clear all action items? This cannot be undone.")) return;
    setIsClearingTasks(true);
    try {
      const { error } = await supabase
        .from("call_tasks")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000");
      if (error) throw error;
      setCallTasks([]);
      showSuccess("All action items cleared.");
    } catch (e: any) {
      showError("Failed to clear tasks.");
    } finally {
      setIsClearingTasks(false);
    }
  };

  const toggleTaskComplete = async (task: any) => {
    const newVal = !task.completed;
    setCallTasks(prev => prev.map(t => t.id === task.id ? { ...t, completed: newVal } : t));
    await supabase.from("call_tasks").update({ completed: newVal }).eq("id", task.id);
  };

  const fetchKnowledgeBase = async () => {
    const { data } = await supabase.from("company_knowledge").select("*").order("created_at", { ascending: false });
    if (data) setKbItems(data);
  };

  const fetchRecordings = async () => {
    setIsFetchingRecordings(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/recordings`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to load recordings");
      }
      const data = await res.json();
      setRecordings(data);
    } catch (e: any) {
      showError(e.message);
    } finally {
      setIsFetchingRecordings(false);
    }
  };

  const deleteRecording = async (sid: string) => {
    setDeletingRecordingSid(sid);
    try {
      const res = await fetch(`${BACKEND_URL}/api/recordings/${sid}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete recording");
      }
      if (playingRecordingSid === sid) {
        audioPlayerRef.current?.pause();
        setPlayingRecordingSid(null);
      }
      setRecordings(prev => prev.filter(r => r.sid !== sid));
      showSuccess("Recording deleted.");
    } catch (e: any) {
      showError(e.message);
    } finally {
      setDeletingRecordingSid(null);
    }
  };

  const clearAllRecordings = async () => {
    if (!confirm("Delete all recordings? This cannot be undone.")) return;
    setIsClearingRecordings(true);
    try {
      await Promise.all(recordings.map(r =>
        fetch(`${BACKEND_URL}/api/recordings/${r.sid}`, { method: 'DELETE' })
      ));
      audioPlayerRef.current?.pause();
      setPlayingRecordingSid(null);
      setRecordings([]);
      showSuccess("All recordings deleted.");
    } catch (e: any) {
      showError("Some recordings could not be deleted.");
    } finally {
      setIsClearingRecordings(false);
    }
  };

  useEffect(() => {
    if (activePage === 'recordings') fetchRecordings();
  }, [activePage]);

  useEffect(() => {
    if (activePage !== 'recordings') {
      audioPlayerRef.current?.pause();
      setPlayingRecordingSid(null);
    }
  }, [activePage]);

  const handlePlayRecording = (sid: string) => {
    const audioUrl = `${BACKEND_URL}/api/recordings/${sid}/audio`;
    if (playingRecordingSid === sid) {
      if (audioPlayerRef.current?.paused) {
        audioPlayerRef.current.play();
      } else {
        audioPlayerRef.current?.pause();
        setPlayingRecordingSid(null);
      }
      return;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.src = audioUrl;
      audioPlayerRef.current.play();
    }
    setPlayingRecordingSid(sid);
  };

  const getTaskContextForCategory = (category: string): string => {
    const cat = category.toLowerCase();
    if (cat.includes('appointment reminder')) return "Calling a dental patient to confirm their appointment. You know their name, doctor, and appointment time from the lead data. Be warm and brief.";
    if (cat.includes('reservation confirmation')) return "Calling a restaurant guest to confirm their reservation tonight. You know their name, time, and party size. Be friendly and quick.";
    if (cat.includes('new lead')) return "Calling a real estate lead who filled out a form. Qualify their interest — buying or selling — and tell them an agent will follow up shortly.";
    if (cat.includes('dental') || cat.includes('dentist')) return "Calling a dental clinic. Focus on appointment reminders and reducing no-shows with AI automation.";
    if (cat.includes('real estate') || cat.includes('realtor') || cat.includes('realty')) return "Calling a real estate agent. Focus on lead follow-up automation and never missing a prospect call.";
    if (cat.includes('hvac') || cat.includes('plumb') || cat.includes('electric')) return "Calling a home services business. Focus on booking more jobs and following up on estimates automatically.";
    if (cat.includes('medical') || cat.includes('clinic') || cat.includes('doctor') || cat.includes('health')) return "Calling a medical practice. Focus on patient appointment reminders and reducing missed appointments.";
    if (cat.includes('law') || cat.includes('legal') || cat.includes('attorney')) return "Calling a law firm. Focus on client intake automation and following up on consultations.";
    if (cat.includes('restaurant') || cat.includes('thai') || cat.includes('italian') || cat.includes('cafe') || cat.includes('sushi') || cat.includes('bistro') || cat.includes('diner') || cat.includes('bar') || cat.includes('grill')) return "Calling a restaurant. Focus on reservation reminder automation and reducing no-shows.";
    return "Calling a local business. Pitch AgentFlow's AI call automation — 24/7 outbound follow-ups, appointment reminders, and lead qualification.";
  };

  const getCustomGreeting = (lead: Lead): string => {
    const cat = lead.category.toLowerCase();
    const m = lead.metadata || {};
    if (cat.includes('appointment reminder')) {
      const time = m['Appointment Time'] || m['Time'] || '';
      const doctor = m['Doctor'] || m['Dentist'] || '';
      const date = m['Appointment Date'] || m['Date'] || 'tomorrow';
      return `Hi, may I speak with ${lead.name}? This is Alex calling from the dental office — quick reminder about your appointment ${date}${time ? ' at ' + time : ''}${doctor ? ' with ' + doctor : ''}.`;
    }
    if (cat.includes('reservation confirmation')) {
      const time = m['Reservation Time'] || m['Time'] || 'tonight';
      const party = m['Party Size'] || m['Guests'] || '';
      return `Hi, is this ${lead.name}? This is Alex calling from the restaurant — confirming your reservation ${time}${party ? ' for ' + party : ''}.`;
    }
    if (cat.includes('new lead')) {
      const interest = m['Property Interest'] || m['Interest'] || '';
      return `Hi, is this ${lead.name}? This is Alex — you recently filled out a form${interest ? ' about ' + interest : ' about buying or selling a home'}. Do you have 60 seconds?`;
    }
    return `Hi, this is Alex calling from AgentFlow. Am I speaking with someone from ${lead.name}?`;
  };

  const getTaskContext = (lead: Lead): string => {
    const base = getTaskContextForCategory(lead.category);
    const m = lead.metadata || {};
    const extraContext = Object.entries(m).map(([key, val]) => `${key}: ${val}`).join(', ');
    return extraContext ? `${base} Additional details about this contact: ${extraContext}.` : base;
  };

  const processCSV = useCallback(async (file: File) => {
    if (!aiApiKey) { showError("Add your AI API key in Settings first — it's needed to parse the CSV."); return; }
    setIsImporting(true);
    try {
      const text = await file.text();
      const result = Papa.parse(text, { skipEmptyLines: true });
      const rows = result.data as string[][];
      if (rows.length < 2) throw new Error("CSV has too few rows.");
      const phoneRegex = /\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]?\d{4}/;
      let phoneCol = -1;
      const numCols = rows[1]?.length || 0;
      for (let col = 0; col < numCols; col++) {
        const matches = rows.slice(1, 6).filter(row => phoneRegex.test(row[col] || ''));
        if (matches.length >= 1) { phoneCol = col; break; }
      }
      const sampleRows = rows.slice(0, 6);
      const sampleText = sampleRows.map(r => r.map(cell => cell.length > 50 ? cell.slice(0, 50) + '...' : cell).join(' | ')).join('\n');
      let colMap: { name: number; phone: number; category: number };
      if (phoneCol !== -1) {
        const llmRes = await fetch(`${BACKEND_URL}/api/chat/llm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: aiProvider, model: aiModel, apiKey: aiApiKey, systemMessage: "You are a CSV column identifier. Respond ONLY with valid JSON, no explanation.", messages: [{ role: 'user', content: `Phone column is already known to be index ${phoneCol}. Only identify: business name column and business category column.\n\nCSV rows:\n${sampleText}\n\nRespond ONLY with JSON like: {"name": 1, "category": 4}` }] }) });
        if (!llmRes.ok) throw new Error("LLM request failed");
        const llmData = await llmRes.json();
        const rawJson = llmData.text.match(/\{[^}]+\}/)?.[0];
        if (!rawJson) throw new Error("Could not parse LLM column mapping response.");
        const partial = JSON.parse(rawJson);
        colMap = { name: partial.name, category: partial.category, phone: phoneCol };
      } else {
        const llmRes = await fetch(`${BACKEND_URL}/api/chat/llm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: aiProvider, model: aiModel, apiKey: aiApiKey, systemMessage: "You are a CSV column identifier. Respond ONLY with valid JSON, no explanation.", messages: [{ role: 'user', content: `Identify which column index (0-based) contains: business name, phone number, business category.\n\nCSV rows:\n${sampleText}\n\nRespond ONLY with JSON like: {"name": 1, "phone": 10, "category": 4}` }] }) });
        if (!llmRes.ok) throw new Error("LLM request failed");
        const llmData = await llmRes.json();
        const rawJson = llmData.text.match(/\{[^}]+\}/)?.[0];
        if (!rawJson) throw new Error("Could not parse LLM column mapping response.");
        colMap = JSON.parse(rawJson);
      }
      const headers = rows[0] as string[];
      const dataRows = rows.slice(1);
      const newLeads: Lead[] = dataRows.map(row => {
        const phone = row[colMap.phone]?.trim() || '';
        const name = row[colMap.name]?.trim() || 'Unknown';
        const category = row[colMap.category]?.trim() || 'Business';
        if (!phone || !/\d{7,}/.test(phone.replace(/\D/g, ''))) return null;
        const metadata: Record<string, string> = {};
        headers.forEach((header, idx) => {
          if (idx !== colMap.phone && idx !== colMap.name && idx !== colMap.category) {
            if (header && row[idx]?.trim()) metadata[header] = row[idx].trim();
          }
        });
        return { id: crypto.randomUUID(), name, phone, category, status: 'not_called' as const, metadata };
      }).filter(Boolean) as Lead[];
      if (newLeads.length === 0) throw new Error("No valid leads found in CSV.");
      setLeads(prev => [...newLeads, ...prev]);
      showSuccess(`Imported ${newLeads.length} leads successfully!`);
    } catch (e: any) {
      showError(e.message || "Failed to import CSV.");
    } finally {
      setIsImporting(false);
    }
  }, [aiApiKey, aiProvider, aiModel]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processCSV(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith('.csv')) processCSV(file);
    else showError("Please drop a .csv file.");
  };

  const toggleLeadSelect = (id: string) => {
    setSelectedLeads(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  };

  const toggleSelectAll = () => {
    const filtered = filteredLeads;
    const allSelected = filtered.every(l => selectedLeads.has(l.id));
    if (allSelected) { setSelectedLeads(prev => { const next = new Set(prev); filtered.forEach(l => next.delete(l.id)); return next; }); }
    else { setSelectedLeads(prev => { const next = new Set(prev); filtered.forEach(l => next.add(l.id)); return next; }); }
  };

  const filteredLeads = leads.filter(l => {
    const statusMatch = leadFilter === 'not_called' ? l.status === 'not_called' : leadFilter === 'called' ? l.status === 'called' : true;
    const categoryMatch = categoryFilter === 'All' || l.category === categoryFilter;
    return statusMatch && categoryMatch;
  });

  const getCategoryCount = (cat: string) => { if (cat === 'All') return leads.length; return leads.filter(l => l.category === cat).length; };

  const waitForCallToEnd = async (callSid: string): Promise<void> => {
    const terminalStatuses = ['completed', 'busy', 'no-answer', 'failed', 'canceled'];
    while (true) {
      await new Promise(r => setTimeout(r, 3000));
      if (campaignAbortRef.current) return;
      try {
        const res = await fetch(`${BACKEND_URL}/api/call/status/${callSid}`);
        if (!res.ok) return;
        const data = await res.json();
        if (terminalStatuses.includes(data.status)) return;
      } catch {
        return;
      }
    }
  };

  const dispatchLeadCall = async (lead: Lead): Promise<string | null> => {
    setCallStatuses(prev => new Map(prev).set('pending_' + lead.id, 'calling'));
    const categoryContext = getTaskContext(lead);
    const callToken = crypto.randomUUID();
    await fetch(`${BACKEND_URL}/api/call/prepare`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callToken,
        customGreeting: getCustomGreeting(lead),
        taskContext: `${categoryContext} You are calling ${lead.name} specifically. Address them by their business name. Category: ${lead.category}.`,
        businessName: lead.name,
      })
    });
    const res = await fetch(`${BACKEND_URL}/api/voice/outbound`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: lead.phone, twilioSid: twilioSid.trim(), twilioToken: twilioToken.trim(), twilioFrom: twilioFrom.trim(), baseUrl: publicUrl.trim(), callToken, businessName: lead.name })
    });
    if (res.ok) {
      const data = await res.json();
      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status: 'called', callSid: data.callSid } : l));
      setActiveCallSid(data.callSid);
      setLiveLogs([]);
      setActiveCampaignCalls(prev => { const next = new Map(prev); next.set(data.callSid, { callSid: data.callSid, name: lead.name, phone: lead.phone, status: 'calling' }); return next; });
      setCallStatuses(prev => { const next = new Map(prev); next.delete('pending_' + lead.id); next.set(data.callSid, 'calling'); return next; });
      saveCallContact(data.callSid, lead.name, lead.phone);
      return data.callSid;
    } else {
      const err = await res.json().catch(() => ({}));
      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status: 'no_answer', failReason: err.error || 'Connection failed' } : l));
      setCallStatuses(prev => { const next = new Map(prev); next.delete('pending_' + lead.id); return next; });
      return null;
    }
  };

  const handleStartCampaign = async () => {
    if (!twilioSid || !twilioToken || !twilioFrom || !publicUrl || !deepgramKey) { showError("Configure Twilio, Deepgram & Public URL in Settings first."); setActivePage('settings'); return; }
    const toDispatch = leads.filter(l => selectedLeads.has(l.id) && l.status === 'not_called');
    if (toDispatch.length === 0) { showError("No uncalled leads selected."); return; }
    setIsCampaignRunning(true); setIsDispatching(true); campaignAbortRef.current = false;
    setActiveCampaignCalls(new Map()); setDispatchProgress({ current: 0, total: toDispatch.length, currentName: '' });
    let successCount = 0, failCount = 0;
    for (let i = 0; i < toDispatch.length; i++) {
      if (campaignAbortRef.current) break;
      const lead = toDispatch[i];
      setDispatchProgress({ current: i + 1, total: toDispatch.length, currentName: lead.name });
      const callSid = await dispatchLeadCall(lead);
      if (!callSid) { failCount++; continue; }
      successCount++;
      await waitForCallToEnd(callSid);
    }
    setIsCampaignRunning(false); setIsDispatching(false); setDispatchProgress(null); setSelectedLeads(new Set());
    if (!campaignAbortRef.current) { showSuccess(`Campaign done — ${successCount} dispatched, ${failCount} failed.`); setActivePage('monitor'); setMonitorTab('live'); }
    else { showSuccess(`Campaign stopped — ${successCount} dispatched so far.`); }
  };

  const handleStopCampaign = () => { campaignAbortRef.current = true; setIsCampaignRunning(false); };
  const deleteLead = (id: string) => { setLeads(prev => prev.filter(l => l.id !== id)); setSelectedLeads(prev => { const next = new Set(prev); next.delete(id); return next; }); };

  const saveSettings = async () => {
    localStorage.setItem("test_agent_persona", agentPersona); localStorage.setItem("test_first_message", firstMessage);
    localStorage.setItem("test_ai_provider", aiProvider); localStorage.setItem("test_ai_model", aiModel);
    localStorage.setItem("test_sys_msg", systemMessage); localStorage.setItem("test_ai_key", aiApiKey);
    localStorage.setItem("test_dg_key", deepgramKey); localStorage.setItem("test_groq_extractor_key", groqExtractorKey);
    localStorage.setItem("deepgram_keywords", JSON.stringify(keywords)); localStorage.setItem("test_intent_corrector", intentCorrectorEnabled.toString());
    localStorage.setItem("test_el_key", elApiKey); localStorage.setItem("test_el_voice", elVoiceId);
    localStorage.setItem("test_twilio_sid", twilioSid.trim()); localStorage.setItem("test_twilio_token", twilioToken.trim());
    localStorage.setItem("test_twilio_from", twilioFrom.trim()); localStorage.setItem("test_public_url", publicUrl.trim());
    try {
      await fetch(`${BACKEND_URL}/api/settings/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callType: 'inbound', agentPersona, firstMessage, provider: aiProvider, model: aiModel, apiKey: aiApiKey, deepgramKey, keywords, intentCorrectorEnabled, groqExtractorKey, elApiKey, elVoiceId, systemMessage, twilioSid: twilioSid.trim(), twilioToken: twilioToken.trim() }) });
      showSuccess("Settings saved & synced for inbound calls!");
    } catch (e) { showError("Saved locally, but failed to sync to backend."); }
  };

  const deleteKnowledgeItem = async (id: string) => {
    if (confirm("Delete protocol?")) { await supabase.from("company_knowledge").delete().eq("id", id); fetchKnowledgeBase(); showSuccess("Deleted"); }
  };

  const handleEditKnowledge = (item: any) => { setEditingKbId(item.id); setKbCategory(item.category); setKbTopic(item.topic); setKbDetails(item.details); };
  const handleCancelEdit = () => { setEditingKbId(null); setKbCategory(""); setKbTopic(""); setKbDetails(""); };

  const handleAddKnowledge = async () => {
    if (!kbCategory.trim() || !kbTopic.trim() || !kbDetails.trim()) { showError("Fill all fields."); return; }
    setIsKbSaving(true);
    try {
      if (editingKbId) { await updateCompanyKnowledge(editingKbId, kbCategory, kbTopic, kbDetails); showSuccess("Protocol updated!"); }
      else { await saveCompanyKnowledge(kbCategory, kbTopic, kbDetails); showSuccess("Protocol saved!"); }
      handleCancelEdit(); fetchKnowledgeBase();
    } catch (e: any) { showError("Failed to save."); }
    finally { setIsKbSaving(false); }
  };

  const handleBulkImport = async () => {
    if (!bulkInput.trim()) return;
    try {
      const rows = bulkInput.split('\n').filter(r => r.trim());
      const parsedItems = rows.map(row => {
        const cols = row.split('\t');
        if (cols.length >= 3) return { category: cols[0].trim(), topic: cols[1].trim(), details: cols.slice(2).join(' ').trim() };
        const csvCols = row.split(',');
        if (csvCols.length >= 3) return { category: csvCols[0].trim(), topic: csvCols[1].trim(), details: csvCols.slice(2).join(' ').trim() };
        return null;
      }).filter(Boolean) as any;
      if (parsedItems.length === 0) throw new Error("Could not detect valid rows.");
      setBulkProgress({ current: 0, total: parsedItems.length, status: 'Generating embeddings & saving...' });
      let successCount = 0;
      for (let i = 0; i < parsedItems.length; i++) {
        try { const item = parsedItems[i]; if (item.category && item.topic && item.details) { await saveCompanyKnowledge(item.category, item.topic, item.details); successCount++; } } catch (e) { console.error("Row error", e); }
        setBulkProgress({ current: i + 1, total: parsedItems.length, status: 'Generating embeddings & saving...' });
      }
      showSuccess(`Successfully imported ${successCount} protocols!`);
      setShowBulkModal(false); setBulkInput(""); fetchKnowledgeBase();
    } catch (e: any) { showError(e.message || "Failed to process bulk import."); }
    finally { setBulkProgress(null); }
  };

  const handleProviderChange = (newProvider: string) => {
    setAiProvider(newProvider);
    if (newProvider === "groq") setAiModel("llama-3.1-8b-instant");
    else if (newProvider === "openrouter") setAiModel("google/gemma-3-27b-it");
    else if (newProvider === "openai") setAiModel("gpt-4o-mini");
    else if (newProvider === "anthropic") setAiModel("claude-sonnet-4-5");
  };

  const handleAddKeyword = () => { if (newKeyword.trim() && !keywords.includes(newKeyword.trim())) { setKeywords([...keywords, newKeyword.trim()]); setNewKeyword(""); } };
  const handleRemoveKeyword = (kw: string) => setKeywords(keywords.filter(k => k !== kw));

  const handleTriggerTaskCall = async (phone: string, context: string, greeting?: string) => {
    const callToken = crypto.randomUUID();
    await fetch(`${BACKEND_URL}/api/call/prepare`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callToken, customGreeting: greeting, taskContext: context, businessName: '' })
    });
    const res = await fetch(`${BACKEND_URL}/api/voice/outbound`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: phone.trim(), twilioSid: twilioSid.trim(), twilioToken: twilioToken.trim(), twilioFrom: twilioFrom.trim(), baseUrl: publicUrl.trim(), callToken, businessName: '' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to trigger call");
    return data;
  };

  const handleTriggerManualCall = async () => {
    if (!taskPhone.trim()) { showError("Phone number is required."); return; }
    if (!twilioSid || !twilioToken || !twilioFrom || !publicUrl || !deepgramKey) { showError("Configure Twilio, Deepgram & Public URL in settings first."); setActivePage('settings'); return; }
    try {
      const data = await handleTriggerTaskCall(taskPhone, taskContext, taskGreeting);
      setActiveCallSid(data.callSid); setLiveLogs([]);
      saveCallContact(data.callSid, 'Manual Call', taskPhone.trim());
      showSuccess(`Task call dispatched to ${taskPhone}!`);
      setTaskPhone(""); setTaskContext(""); setTaskGreeting("");
      setActivePage('monitor'); setMonitorTab('live');
    } catch (err: any) { showError(err.message); }
  };

  const copyWebhook = () => {
    const url = `${publicUrl || 'https://api.yourdomain.com'}/api/voice/inbound`;
    navigator.clipboard.writeText(url);
    setCopiedWebhook(true); showSuccess("Copied to clipboard");
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const toggleNumberExpand = (number: string) => {
    setExpandedNumbers(prev => { const next = new Set(prev); if (next.has(number)) next.delete(number); else next.add(number); return next; });
  };

  const inferCategory = (task: string): string => {
    const t = task.toLowerCase();
    if (t.includes('reschedule') || t.includes('rebook')) return 'Reschedule';
    if (t.includes('pricing') || t.includes('cost') || t.includes('plan') || t.includes('trial')) return 'Sales';
    if (t.includes('call back') || t.includes('reach out') || t.includes('follow up') || t.includes('contact')) return 'Follow-up';
    if (t.includes('appointment') || t.includes('confirm') || t.includes('reminder')) return 'Appointment';
    if (t.includes('send') || t.includes('email') || t.includes('info')) return 'Send Info';
    return 'Task';
  };

  const relativeTime = (dateStr: string): string => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days === 1) return 'Yesterday';
    return `${days} days ago`;
  };

  const totalCalls = callsBySid.size;
  const pendingTasks = callTasks.filter(t => !t.completed);
  const uncalledLeads = leads.filter(l => l.status === 'not_called');

  const NavItem = ({ id, icon, label, badge }: { id: typeof activePage, icon: React.ReactNode, label: string, badge?: number }) => {
    const active = activePage === id;
    return (
      <button onClick={() => setActivePage(id)} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-sm font-medium ${active ? 'bg-indigo-50 text-indigo-700 shadow-sm' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'}`}>
        <span className={active ? "text-indigo-600" : "text-slate-400"}>{icon}</span>
        <span className="flex-1 text-left">{label}</span>
        {badge !== undefined && badge > 0 && <span className="bg-indigo-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">{badge}</span>}
      </button>
    );
  };

  const getPageTitle = () => {
    switch(activePage) {
      case 'dashboard': return 'Dashboard Overview';
      case 'leads': return 'Lead Management';
      case 'monitor': return 'Call Monitor';
      case 'calls': return 'Dispatch & Telephony';
      case 'kb': return 'Knowledge Base';
      case 'recordings': return 'Call Recordings';
      case 'settings': return 'System Settings';
      default: return '';
    }
  };

  const selectedCallLogs = selectedHistoryCall ? (callsBySid.get(selectedHistoryCall)?.logs || []) : [];

  const statusBadge = (lead: Lead) => {
    if (lead.status === 'called') {
      const callStatus = lead.callSid ? callStatuses.get(lead.callSid) : undefined;
      return (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-green-700 bg-green-50 border border-green-100 px-2 py-0.5 rounded-full">Called</span>
          {callStatus === 'live' && <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live</span>}
          {callStatus === 'calling' && <span className="flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full"><Loader2 size={10} className="animate-spin" /> Ringing</span>}
          {callStatus === 'ended' && <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">Ended</span>}
        </div>
      );
    }
    if (lead.status === 'no_answer') return (
      <div className="flex flex-col gap-0.5">
        <span className="text-[10px] font-bold text-orange-700 bg-orange-50 border border-orange-100 px-2 py-0.5 rounded-full flex items-center gap-1 w-fit"><AlertTriangle size={10} /> No Answer</span>
        {lead.failReason && <span className="text-[9px] text-slate-400 font-mono pl-0.5">{lead.failReason.slice(0, 40)}</span>}
      </div>
    );
    if (lead.status === 'failed') return <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-100 px-2 py-0.5 rounded-full flex items-center gap-1 w-fit"><AlertTriangle size={10} /> Failed</span>;
    return <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-100 px-2 py-0.5 rounded-full">Not Called</span>;
  };

  const liveCampaignCalls = Array.from(activeCampaignCalls.values()).filter(c => c.status !== 'ended');

  return (
    <div className="flex min-h-screen bg-[#f8fafc] font-sans selection:bg-indigo-100 selection:text-indigo-900">
      
      <audio ref={audioPlayerRef} onEnded={() => setPlayingRecordingSid(null)} onError={() => { setPlayingRecordingSid(null); showError("Failed to load audio."); }} />
      <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 w-[240px] h-screen bg-white border-r border-slate-200 flex flex-col z-40 shadow-sm">
        <div className="flex items-center gap-3 px-6 py-6 border-b border-slate-100">
          <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-md shadow-indigo-600/20">
            <Zap size={20} fill="currentColor" />
          </div>
          <span className="font-bold text-xl text-slate-800 tracking-tight">AgentFlow</span>
        </div>
        <nav className="flex-1 px-4 py-6 space-y-1.5">
          <NavItem id="dashboard" icon={<LayoutDashboard size={18} />} label="Dashboard" badge={pendingTasks.length} />
          <NavItem id="leads" icon={<Users size={18} />} label="Leads" badge={uncalledLeads.length} />
          <NavItem id="monitor" icon={<Radio size={18} />} label="Call Monitor" />
          <NavItem id="calls" icon={<PhoneCall size={18} />} label="Calls & Dispatch" />
          <NavItem id="kb" icon={<BookOpen size={18} />} label="Knowledge Base" />
          <NavItem id="recordings" icon={<Mic size={18} />} label="Recordings" />
        </nav>
        <div className="p-4 border-t border-slate-100">
          <NavItem id="settings" icon={<Settings size={18} />} label="Settings" />
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 ml-[240px] flex flex-col min-w-0">
        <header className="sticky top-0 bg-white/80 backdrop-blur-md border-b border-slate-200 px-8 py-5 flex items-center justify-between z-30 shadow-sm">
          <h1 className="text-xl font-bold text-slate-800 tracking-tight">{getPageTitle()}</h1>
          <div className="flex items-center gap-2 bg-green-50 text-green-700 px-3 py-1.5 rounded-full border border-green-200 shadow-sm">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-wider">System Online</span>
          </div>
        </header>

        <main className="p-8 flex-1">

          {/* DASHBOARD */}
          {activePage === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                {[
                  { label: 'Total Calls', value: totalCalls, icon: <Phone className="text-indigo-500" size={20} /> },
                  { label: 'Pending Tasks', value: pendingTasks.length, icon: <ClipboardList className="text-amber-500" size={20} /> },
                  { label: 'Leads Ready', value: uncalledLeads.length, icon: <Users className="text-purple-500" size={20} /> },
                ].map(({ label, value, icon }) => (
                  <div key={label} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
                    <div className="flex justify-between items-start mb-4">
                      <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">{label}</h3>
                      {icon}
                    </div>
                    <p className="text-4xl font-bold text-slate-800">{value}</p>
                  </div>
                ))}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Agent Status</h3>
                    <ShieldCheck className="text-green-500" size={20} />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse" />
                    <p className="text-2xl font-bold text-slate-800">Ready</p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                  <h2 className="font-bold text-slate-800 flex items-center gap-2">
                    <ClipboardList size={18} className="text-amber-500" />
                    Action Items
                    {pendingTasks.length > 0 && <span className="text-xs font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">{pendingTasks.length} pending</span>}
                  </h2>
                  <div className="flex items-center gap-2">
                    {callTasks.length > 0 && (
                      <button
                        onClick={clearAllTasks}
                        disabled={isClearingTasks}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-xs font-bold transition-all shadow-sm disabled:opacity-50"
                      >
                        {isClearingTasks ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        Clear All
                      </button>
                    )}
                    <button onClick={fetchCallTasks} className="p-2 text-slate-400 hover:text-indigo-600 transition-colors">
                      <RefreshCw size={16} className={isLoadingTasks ? "animate-spin" : ""} />
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {isLoadingTasks ? (
                    <div className="p-8 flex justify-center"><Loader2 size={24} className="animate-spin text-indigo-400" /></div>
                  ) : callTasks.length === 0 ? (
                    <div className="p-12 text-center text-slate-400 flex flex-col items-center">
                      <ClipboardList size={32} className="opacity-20 mb-3" />
                      <p className="text-sm">No action items yet</p>
                      <p className="text-xs mt-1">Tasks are automatically extracted from call conversations.</p>
                    </div>
                  ) : (
                    callTasks.map((task) => (
                      <div key={task.id} className={`px-6 py-4 flex items-start gap-4 border-l-4 ${
                        task.completed ? 'border-green-400 opacity-50' : 'border-amber-400'
                      } hover:bg-slate-50/80 transition-colors`}>
                        <button onClick={() => toggleTaskComplete(task)} className="mt-1 shrink-0">
                          {task.completed ? <CheckSquare size={20} className="text-green-500" /> : <Square size={20} className="text-slate-400 hover:text-indigo-600" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium leading-snug ${task.completed ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                            {task.task}
                          </p>
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            <span className="text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-100 px-2 py-0.5 rounded-full">
                              {inferCategory(task.task)}
                            </span>
                            <span className="text-[10px] text-slate-400">{relativeTime(task.created_at)}</span>
                            <button
                              onClick={() => { setActivePage('monitor'); setMonitorTab('history'); setSelectedHistoryCall(task.call_sid); }}
                              className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 px-2 py-0.5 rounded-full transition-colors"
                            >
                              View Transcript →
                            </button>
                          </div>
                        </div>
                        {!task.completed && (
                          <span className="shrink-0 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-100 px-2 py-1 rounded-md uppercase tracking-wider">Pending</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* LEADS */}
          {activePage === 'leads' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => !isImporting && fileInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all duration-200 ${isDragging ? 'border-indigo-500 bg-indigo-50/60 scale-[1.01]' : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/30'} ${isImporting ? 'pointer-events-none' : ''}`}
              >
                {isImporting ? (
                  <div className="flex flex-col items-center gap-3 text-indigo-600"><Loader2 size={36} className="animate-spin" /><p className="font-bold text-sm">AI is analyzing your CSV columns...</p></div>
                ) : (
                  <>
                    <div className="w-14 h-14 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center mb-4 shadow-sm"><FileUp size={28} className="text-indigo-500" /></div>
                    <p className="font-bold text-slate-800 text-base mb-1">Drop your CSV here or click to upload</p>
                    <p className="text-sm text-slate-500 text-center max-w-md">Phone numbers are detected by pattern matching.</p>
                    <div className="mt-4 flex items-center gap-2 text-[11px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-full"><Zap size={12} fill="currentColor" /> Regex + AI Column Detection</div>
                  </>
                )}
              </div>

              {isDispatching && dispatchProgress && (
                <div className="bg-indigo-600 text-white rounded-2xl px-6 py-4 flex items-center justify-between shadow-lg shadow-indigo-600/20">
                  <div className="flex items-center gap-4">
                    <div className="p-2 bg-white/20 rounded-xl"><Radio size={20} className="animate-pulse" /></div>
                    <div>
                      <p className="font-bold text-sm">Campaign Running</p>
                      <p className="text-indigo-200 text-xs mt-0.5">Calling <span className="text-white font-bold">{dispatchProgress.currentName}</span> · {dispatchProgress.current} of {dispatchProgress.total}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="w-40 bg-white/20 rounded-full h-2 overflow-hidden">
                      <div className="bg-white h-full transition-all duration-500" style={{ width: `${(dispatchProgress.current / dispatchProgress.total) * 100}%` }} />
                    </div>
                    <button onClick={handleStopCampaign} className="flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all border border-white/30"><StopCircle size={14} /> Stop</button>
                  </div>
                </div>
              )}

              {liveCampaignCalls.length > 0 && (
                <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-100 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <h3 className="font-bold text-emerald-800 text-sm">Live Calls ({liveCampaignCalls.length})</h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {liveCampaignCalls.map(call => (
                      <div key={call.callSid} className="px-5 py-3 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className={`p-1.5 rounded-lg ${call.status === 'live' ? 'bg-emerald-100 text-emerald-600' : call.status === 'calling' ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-400'}`}><Phone size={14} /></div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{call.name}</p>
                            <p className="text-[11px] font-mono text-slate-400">{call.phone}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {call.status === 'live' && <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2.5 py-1 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live</span>}
                          {call.status === 'calling' && <span className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-full"><Loader2 size={11} className="animate-spin" /> Ringing</span>}
                          <button onClick={() => handleHangupCall(call.callSid)} className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-bold transition-all shadow-sm"><PhoneOff size={12} /> Hang Up</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-bold text-slate-800 flex items-center gap-2"><Users size={18} className="text-indigo-500" />Leads<span className="text-xs font-bold bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full">{leads.length}</span></h2>
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                      {(['all', 'not_called', 'called'] as const).map(f => (
                        <button key={f} onClick={() => setLeadFilter(f)} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${leadFilter === f ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                          {f === 'all' ? 'All' : f === 'not_called' ? 'Not Called' : 'Called'}
                        </button>
                      ))}
                    </div>
                    {selectedLeads.size > 0 && !isDispatching && (
                      <button onClick={handleStartCampaign} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2 rounded-xl text-xs transition-all shadow-md shadow-indigo-600/20"><PlayCircle size={16} /> Start Campaign ({selectedLeads.size})</button>
                    )}
                    {isCampaignRunning && <button onClick={handleStopCampaign} className="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-xl text-xs transition-all shadow-sm"><StopCircle size={14} /> Stop Campaign</button>}
                    {leads.length > 0 && <button onClick={() => { if (confirm("Clear all leads?")) { setLeads([]); setSelectedLeads(new Set()); } }} className="flex items-center gap-2 bg-white border border-red-200 text-red-500 hover:bg-red-50 font-bold px-3 py-2 rounded-xl text-xs transition-all shadow-sm"><Trash2 size={14} /> Clear All</button>}
                  </div>
                </div>
                {leads.length > 0 && (
                  <div className="px-6 py-3 border-b border-slate-100 bg-white overflow-x-auto">
                    <div className="flex gap-2 min-w-max">
                      {uniqueCategories.map(cat => {
                        const count = getCategoryCount(cat);
                        const isActive = categoryFilter === cat;
                        return (
                          <button key={cat} onClick={() => setCategoryFilter(cat)} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border ${isActive ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20' : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50/50'}`}>
                            {cat}
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {filteredLeads.length === 0 ? (
                  <div className="p-16 flex flex-col items-center text-slate-400"><Users size={48} className="opacity-10 mb-4" /><p className="text-sm font-medium">{leads.length === 0 ? "No leads yet — upload a CSV to get started" : "No leads match this filter"}</p></div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 sticky top-0 z-10">
                        <tr>
                          <th className="px-4 py-3 border-b border-slate-100 w-10"><button onClick={toggleSelectAll} className="text-slate-400 hover:text-indigo-600 transition-colors">{filteredLeads.every(l => selectedLeads.has(l.id)) && filteredLeads.length > 0 ? <CheckSquare size={18} className="text-indigo-600" /> : <Square size={18} />}</button></th>
                          <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Name</th>
                          <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Phone</th>
                          <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Category</th>
                          <th className="px-4 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Status</th>
                          <th className="px-4 py-3 border-b border-slate-100 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredLeads.map(lead => (
                          <tr key={lead.id} className={`transition-colors group ${lead.status === 'no_answer' ? 'bg-orange-50/30' : lead.status === 'failed' ? 'bg-red-50/20' : selectedLeads.has(lead.id) ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'}`}>
                            <td className="px-4 py-3"><button onClick={() => toggleLeadSelect(lead.id)} className="text-slate-400 hover:text-indigo-600 transition-colors">{selectedLeads.has(lead.id) ? <CheckSquare size={18} className="text-indigo-600" /> : <Square size={18} />}</button></td>
                            <td className="px-4 py-3">
                              <span className="text-sm font-semibold text-slate-800">{lead.name}</span>
                              {lead.metadata && Object.keys(lead.metadata).length > 0 && (
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                  {Object.entries(lead.metadata).slice(0, 3).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3"><span className="text-sm font-mono text-slate-600">{lead.phone}</span></td>
                            <td className="px-4 py-3"><span className="text-xs font-bold text-purple-700 bg-purple-50 border border-purple-100 px-2 py-0.5 rounded-md">{lead.category}</span></td>
                            <td className="px-4 py-3">{statusBadge(lead)}</td>
                            <td className="px-4 py-3"><button onClick={() => deleteLead(lead.id)} className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"><Trash2 size={14} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MONITOR */}
          {activePage === 'monitor' && (
            <div className="h-[calc(100vh-140px)] flex flex-col animate-in fade-in zoom-in-95 duration-300">
              <div className="flex gap-1 mb-4 bg-slate-100 p-1 rounded-xl w-fit">
                <button onClick={() => setMonitorTab('live')} className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold transition-all ${monitorTab === 'live' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                  <Radio size={15} className={monitorTab === 'live' ? 'text-red-500 animate-pulse' : ''} />
                  Live
                  {activeCallSid && monitorTab !== 'live' && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />}
                </button>
                <button onClick={() => setMonitorTab('history')} className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold transition-all ${monitorTab === 'history' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                  <History size={15} />
                  History
                  <span className="text-[10px] font-bold bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-full">{callsBySid.size}</span>

                </button>
              </div>

              {monitorTab === 'live' && (
                <LiveMonitor
                  activeCallSid={activeCallSid}
                  liveLogs={liveLogs}
                  onHangup={handleHangup}
                  onClear={clearLiveMonitor}
                  liveEndRef={liveEndRef}
                />
              )}

              {monitorTab === 'history' && (
                <div className="flex-1 flex gap-6 min-h-0">
                  <div className="w-[320px] shrink-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center shrink-0">
                      <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2"><History size={16} className="text-indigo-500" /> Call History</h3>
                      <div className="flex items-center gap-2">
                        {callsByContact.size > 0 && (
                          <button
                            onClick={clearAllHistory}
                            disabled={isClearingHistory}
                            className="flex items-center gap-1 px-2 py-1 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-[10px] font-bold transition-all disabled:opacity-50"
                          >
                            {isClearingHistory ? <Loader2 size={10} className="animate-spin" /> : <Trash2 size={10} />}
                            Clear All
                          </button>
                        )}
                        <button onClick={fetchAllLogs} className="text-slate-400 hover:text-indigo-600 transition-colors"><RefreshCw size={14} className={isRefreshingLogs ? "animate-spin" : ""} /></button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                      {callsByContact.size === 0 ? (
                        <div className="p-10 flex flex-col items-center text-slate-400"><History size={32} className="opacity-10 mb-3" /><p className="text-xs font-medium text-center">No call history yet</p></div>
                      ) : (
                        Array.from(callsByContact.entries()).map(([contactKey, calls]) => {
                          const isExpanded = expandedNumbers.has(contactKey);
                          const firstCall = calls[0] as any;
                          const displayName = firstCall.contactName || firstCall.businessName || firstCall.toNumber;
                          const displayPhone = firstCall.contactPhone !== firstCall.contactName ? firstCall.contactPhone : firstCall.toNumber;
                          return (
                            <div key={contactKey}>
                              <button onClick={() => toggleNumberExpand(contactKey)} className="w-full px-5 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors text-left">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className={`shrink-0 p-2 rounded-lg ${firstCall.type === 'Outbound' ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'}`}>{firstCall.type === 'Outbound' ? <PhoneCall size={14} /> : <Phone size={14} />}</div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-800 truncate">{displayName}</p>
                                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">{displayPhone}</p>
                                    <p className="text-[10px] text-slate-400 mt-0.5">{(calls as any[]).length} call{(calls as any[]).length !== 1 ? 's' : ''}</p>
                                  </div>
                                </div>
                                {isExpanded ? <ChevronUp size={16} className="shrink-0 text-slate-400" /> : <ChevronDown size={16} className="shrink-0 text-slate-400" />}
                              </button>
                              {isExpanded && (calls as any[]).map((call: any) => (
                                <div key={call.sid} className={`flex items-center border-t border-slate-100 group ${selectedHistoryCall === call.sid ? 'bg-indigo-50' : 'hover:bg-slate-50 bg-slate-50/50'}`}>
                                  <button onClick={() => setSelectedHistoryCall(call.sid)} className="flex-1 px-5 py-3 flex items-center justify-between text-left">
                                    <div className="pl-9">
                                      <p className="text-xs font-bold text-slate-700">{new Date(call.startTime).toLocaleDateString()}</p>
                                      <p className="text-[10px] text-slate-400 mt-0.5">{new Date(call.startTime).toLocaleTimeString()} · {call.logs.length} messages</p>
                                    </div>
                                    <ChevronRight size={14} className={`shrink-0 ${selectedHistoryCall === call.sid ? 'text-indigo-500' : 'text-slate-300'}`} />
                                  </button>
                                  <button
                                    onClick={() => deleteCallHistory(call.sid)}
                                    disabled={isDeletingCallSid === call.sid}
                                    className="shrink-0 mr-3 p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover:opacity-100 disabled:opacity-50"
                                  >
                                    {isDeletingCallSid === call.sid ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                                  </button>
                                </div>
                              ))}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
                    {!selectedHistoryCall ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-slate-400"><History size={48} className="opacity-10 mb-4" /><p className="text-sm font-medium">Select a call to view its transcript</p></div>
                    ) : (
                      <>
                        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 shrink-0">
                          <div className="flex items-center justify-between">
                            <div>
                              <h3 className="font-bold text-slate-800 text-sm">
                                {callsBySid.get(selectedHistoryCall)?.contactName || callsBySid.get(selectedHistoryCall)?.businessName || 'Call Transcript'}
                              </h3>
                              <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                                {callsBySid.get(selectedHistoryCall)?.contactPhone || callsBySid.get(selectedHistoryCall)?.toNumber} · {selectedHistoryCall.slice(0, 16)}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <p className="text-xs font-bold text-slate-600">{new Date(callsBySid.get(selectedHistoryCall)!.startTime).toLocaleString()}</p>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${callsBySid.get(selectedHistoryCall)!.type === 'Inbound' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>{callsBySid.get(selectedHistoryCall)!.type}</span>
                              </div>
                              <button
                                onClick={() => deleteCallHistory(selectedHistoryCall)}
                                disabled={isDeletingCallSid === selectedHistoryCall}
                                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all disabled:opacity-50"
                                title="Delete this transcript"
                              >
                                {isDeletingCallSid === selectedHistoryCall ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/50">
                          {selectedCallLogs.map((log, idx) => (
                            <div key={idx} className={`flex ${log.role === 'user' ? 'justify-end' : log.role === 'system' ? 'justify-center' : 'justify-start'}`}>
                              {log.role === 'system' ? (
                                <div className="bg-slate-200/50 px-4 py-1.5 rounded-full border border-slate-200/60"><span className="text-[11px] font-bold tracking-wide uppercase text-slate-500">{log.content}</span></div>
                              ) : (
                                <div className={`flex flex-col ${log.role === 'user' ? 'items-end' : 'items-start'} max-w-[75%]`}>
                                  <div className={`p-4 text-sm leading-relaxed shadow-sm ${log.role === 'user' ? 'bg-white border border-slate-200 text-slate-800 rounded-2xl rounded-br-sm' : 'bg-indigo-600 text-white rounded-2xl rounded-bl-sm'}`}>{log.content}</div>
                                  <span className="text-[9px] text-slate-400 mt-1.5 px-1 font-medium">{new Date(log.created_at).toLocaleTimeString()}</span>
                                </div>
                              )}
                            </div>
                          ))}
                          <div ref={historyEndRef} />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CALLS */}
          {activePage === 'calls' && (
            <div className="max-w-3xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                  <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl"><Phone size={24} /></div>
                  <div><h2 className="text-xl font-bold text-slate-800">Dispatch Agent Call</h2><p className="text-sm text-slate-500 mt-1">Initiate an outbound call and assign the agent a specific task.</p></div>
                </div>
                <div className="space-y-5">
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 block">Target Phone Number <span className="text-red-500">*</span></label>
                    <input type="text" placeholder="+1 (555) 000-0000" value={taskPhone} onChange={(e) => setTaskPhone(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all shadow-sm" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center justify-between">Task / Mission Objective<span className="text-[10px] font-normal text-slate-400 normal-case bg-slate-100 px-2 py-0.5 rounded-md">Optional Context</span></label>
                    <textarea value={taskContext} onChange={(e) => setTaskContext(e.target.value)} placeholder="e.g. Call Jon and tell him his order #123 has been canceled..." className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all shadow-sm min-h-[100px] resize-none" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center justify-between">Custom Greeting<span className="text-[10px] font-normal text-amber-600 normal-case bg-amber-50 px-2 py-0.5 rounded-md border border-amber-100">Overrides Settings Default</span></label>
                    <textarea value={taskGreeting} onChange={(e) => setTaskGreeting(e.target.value)} placeholder={firstMessage || "e.g. Hi Jon, this is Alex from support..."} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all shadow-sm min-h-[80px] resize-none" />
                  </div>
                  <button onClick={handleTriggerManualCall} disabled={!taskPhone.trim()} className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:shadow-none text-white font-bold py-4 rounded-xl transition-all text-sm flex justify-center items-center gap-2 mt-4 shadow-lg shadow-indigo-600/20">
                    <PhoneCall size={18} /> Dispatch Outbound Call
                  </button>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-5"><Activity size={100} /></div>
                <div className="relative z-10">
                  <h3 className="text-lg font-bold text-slate-800 mb-2">Inbound Telephony</h3>
                  <p className="text-sm text-slate-500 mb-6">Point your Twilio phone number webhook to this URL to receive inbound calls.</p>
                  <div className="flex gap-3">
                    <input type="text" readOnly value={`${publicUrl || 'https://api.yourdomain.com'}/api/voice/inbound`} className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-mono text-slate-600 outline-none shadow-inner" />
                    <button onClick={copyWebhook} className="bg-slate-800 hover:bg-slate-900 text-white font-bold px-6 py-3 rounded-xl transition-all flex items-center gap-2 shadow-sm whitespace-nowrap">
                      {copiedWebhook ? <CheckCircle2 size={18} className="text-green-400" /> : <Copy size={18} />}
                      {copiedWebhook ? 'Copied!' : 'Copy URL'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* KNOWLEDGE BASE */}
          {activePage === 'kb' && (
            <div className="flex flex-col lg:flex-row gap-8 animate-in fade-in duration-500 h-[calc(100vh-140px)]">
              <div className="w-full lg:w-[400px] shrink-0">
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm sticky top-0">
                  <div className="flex items-center gap-3 mb-6">
                    <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Database size={20} /></div>
                    <div><h3 className="font-bold text-slate-800 text-base">{editingKbId ? 'Edit Protocol' : 'Add New Protocol'}</h3><p className="text-xs text-slate-500 mt-0.5">Embeds to Vector DB</p></div>
                    {editingKbId && <button onClick={handleCancelEdit} className="ml-auto text-slate-400 hover:text-slate-600 bg-slate-50 p-1.5 rounded-lg transition-colors"><X size={16} /></button>}
                  </div>
                  <div className="space-y-4">
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Category</label><input type="text" placeholder="e.g. Pricing, Support, FAQ" value={kbCategory} onChange={(e) => setKbCategory(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-colors" /></div>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Topic / Title</label><input type="text" placeholder="e.g. Refund Policy Rules" value={kbTopic} onChange={(e) => setKbTopic(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-colors" /></div>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Detailed Instructions</label><textarea placeholder="Specific facts or instructions the agent must follow..." value={kbDetails} onChange={(e) => setKbDetails(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-colors min-h-[160px] resize-none" /></div>
                    <div className="pt-2"><button onClick={handleAddKnowledge} disabled={isKbSaving} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl transition-all text-sm flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20">{isKbSaving ? <><Loader2 size={16} className="animate-spin" /> Saving to DB...</> : editingKbId ? 'Update Protocol' : 'Save Protocol'}</button></div>
                  </div>
                </div>
              </div>
              <div className="flex-1 flex flex-col min-w-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2">Active Knowledge Base<span className="text-xs font-bold bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full">{kbItems.length}</span></h3>
                  <div className="flex gap-2">
                    <button onClick={() => setShowBulkModal(true)} className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 hover:bg-indigo-100 px-4 py-2 rounded-lg flex items-center gap-2 transition-all shadow-sm"><UploadCloud size={14} /> Bulk Import</button>
                    <button onClick={fetchKnowledgeBase} className="p-2 text-slate-500 hover:text-indigo-600 bg-white border border-slate-200 rounded-lg shadow-sm transition-colors"><RefreshCw size={14} /></button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-6 bg-slate-50/30">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {kbItems.length === 0 ? (
                      <div className="col-span-full flex flex-col items-center justify-center text-slate-400 py-24 bg-white rounded-2xl border border-dashed border-slate-200"><Database size={40} className="opacity-20 mb-4" /><p className="text-sm font-medium">Your knowledge base is empty</p></div>
                    ) : (
                      kbItems.map((item) => (
                        <div key={item.id} className={`bg-white border p-5 rounded-2xl shadow-sm group relative transition-all duration-300 hover:shadow-md ${editingKbId === item.id ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 'border-slate-200 hover:border-indigo-200'}`}>
                          <div className="absolute top-4 right-4 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => handleEditKnowledge(item)} className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 bg-slate-50 rounded-lg transition-colors shadow-sm"><Edit3 size={14} /></button>
                            <button onClick={() => deleteKnowledgeItem(item.id)} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 bg-slate-50 rounded-lg transition-colors shadow-sm"><Trash2 size={14} /></button>
                          </div>
                          <div className="flex items-center gap-2 mb-3"><span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-md uppercase tracking-wider">{item.category}</span><span className="text-[9px] text-slate-400 font-mono bg-slate-100 px-2 py-1 rounded-md">{item.id.slice(0,8)}</span></div>
                          <h4 className="font-bold text-base text-slate-800 mb-2 pr-16">{item.topic}</h4>
                          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{item.details}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* RECORDINGS */}
          {activePage === 'recordings' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-5xl mx-auto">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100vh-140px)]">
                <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
                  <div>
                    <h2 className="font-bold text-slate-800 flex items-center gap-2"><Mic size={18} className="text-indigo-500"/> Call Recordings</h2>
                    <p className="text-xs text-slate-500 mt-1">Click play to listen directly in the app.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {recordings.length > 0 && (
                      <button
                        onClick={clearAllRecordings}
                        disabled={isClearingRecordings}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-xs font-bold transition-all shadow-sm disabled:opacity-50"
                      >
                        {isClearingRecordings ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        Clear All
                      </button>
                    )}
                    <button onClick={fetchRecordings} disabled={isFetchingRecordings} className="flex items-center gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-all disabled:opacity-50 shadow-sm">
                      <RefreshCw size={14} className={isFetchingRecordings ? "animate-spin" : ""} /> Refresh
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-0">
                  {isFetchingRecordings && recordings.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4"><Loader2 size={32} className="animate-spin text-indigo-500" /><p className="text-sm font-medium">Fetching recordings from Twilio...</p></div>
                  ) : recordings.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 p-8"><Mic size={48} className="opacity-10 mb-4" /><p className="text-sm font-medium">No recordings found</p></div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 sticky top-0 z-10">
                        <tr>
                          <th className="px-6 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Date & Time</th>
                          <th className="px-6 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Call SID</th>
                          <th className="px-6 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">Duration</th>
                          <th className="px-6 py-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {recordings.map((rec) => (
                          <tr key={rec.sid} className={`transition-colors group ${playingRecordingSid === rec.sid ? 'bg-indigo-50/60' : 'hover:bg-slate-50/80'}`}>
                            <td className="px-6 py-4"><span className="text-sm text-slate-800 font-medium">{new Date(rec.dateCreated).toLocaleDateString()}</span><span className="text-xs text-slate-500 ml-2">{new Date(rec.dateCreated).toLocaleTimeString()}</span></td>
                            <td className="px-6 py-4"><span className="text-xs text-slate-500 font-mono bg-slate-100 px-2 py-1 rounded-md">{rec.callSid?.slice(0, 16)}...</span></td>
                            <td className="px-6 py-4 text-sm text-slate-600">{rec.duration}s</td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                {playingRecordingSid === rec.sid && <div className="flex items-center gap-2 bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg text-xs font-bold animate-pulse"><span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-ping" />Playing...</div>}
                                <button onClick={() => handlePlayRecording(rec.sid)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm border ${playingRecordingSid === rec.sid ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700' : 'bg-white border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200'}`}>
                                  {playingRecordingSid === rec.sid ? <Pause size={14} /> : <Play size={14} />}
                                  {playingRecordingSid === rec.sid ? 'Pause' : 'Play'}
                                </button>
                                <a href={`${BACKEND_URL}/api/recordings/${rec.sid}/audio`} download={`${rec.sid}.mp3`} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 border border-indigo-100 text-indigo-600 hover:bg-indigo-100 rounded-lg text-xs font-bold transition-all shadow-sm"><Download size={14} /> Download</a>
                                <button
                                  onClick={() => deleteRecording(rec.sid)}
                                  disabled={deletingRecordingSid === rec.sid}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-xs font-bold transition-all shadow-sm disabled:opacity-50"
                                >
                                  {deletingRecordingSid === rec.sid ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {activePage === 'settings' && (
            <div className="max-w-4xl mx-auto pb-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="flex justify-between items-end mb-8">
                <div><h2 className="text-2xl font-bold text-slate-800">System Configuration</h2><p className="text-sm text-slate-500 mt-1">Configure your AI agent's brain, voice, and telephony settings.</p></div>
                <button onClick={saveSettings} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 py-2.5 rounded-xl transition-all text-sm shadow-md shadow-indigo-600/20 flex items-center gap-2"><CheckCircle2 size={18} /> Save Settings</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                  <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><User size={18} className="text-indigo-500"/> Agent Identity</h3>
                  <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Agent Persona</label><textarea value={agentPersona} onChange={(e) => setAgentPersona(e.target.value)} placeholder="e.g. You are Alex, a friendly sales rep..." className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all min-h-[100px] resize-none" /></div>
                  <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">First Message (Global Default)</label><textarea value={firstMessage} onChange={(e) => setFirstMessage(e.target.value)} placeholder="e.g. Hi, this is Alex from RemotionStudio..." className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all min-h-[80px] resize-none" /></div>
                  <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">System Prompt / Core Rules</label><textarea value={systemMessage} onChange={(e) => setSystemMessage(e.target.value)} placeholder="Define strict rules, boundary conditions..." className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all min-h-[140px] resize-none font-mono text-xs" /></div>
                </div>
                <div className="space-y-8">
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><Bot size={18} className="text-indigo-500"/> AI Engine</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Provider</label><select value={aiProvider} onChange={(e) => handleProviderChange(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500"><option value="groq">Groq</option><option value="openrouter">OpenRouter</option><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option></select></div>
                      <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Model</label><input type="text" value={aiModel} onChange={(e) => setAiModel(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono" /></div>
                    </div>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">API Key</label><input type="password" placeholder="sk-..." value={aiApiKey} onChange={(e) => setAiApiKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono tracking-widest" /></div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><Activity size={18} className="text-indigo-500"/> Speech to Text (Deepgram)</h3>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Deepgram API Key</label><input type="password" value={deepgramKey} onChange={(e) => setDeepgramKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono tracking-widest" /></div>
                    <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-4 flex items-start gap-3">
                      <div className="mt-0.5"><input type="checkbox" id="intentCorrector" checked={intentCorrectorEnabled} onChange={(e) => setIntentCorrectorEnabled(e.target.checked)} className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-indigo-300" /></div>
                      <div><label htmlFor="intentCorrector" className="text-sm font-bold text-indigo-900 cursor-pointer block">Enable Intent Corrector</label><p className="text-xs text-indigo-700 mt-1">Uses AI to fix low confidence audio transcripts before generating a response.</p></div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Vocabulary / Keywords</label>
                      <div className="flex gap-2">
                        <input type="text" placeholder="e.g. AgentFlow" value={newKeyword} onChange={(e) => setNewKeyword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAddKeyword()} className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500" />
                        <button onClick={handleAddKeyword} className="bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-2 rounded-xl transition-all text-sm shadow-sm">Add</button>
                      </div>
                      {keywords.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-3">
                          {keywords.map((kw, i) => (
                            <span key={i} className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg text-xs font-bold border border-indigo-100">{kw}<button onClick={() => handleRemoveKeyword(kw)} className="text-indigo-400 hover:text-indigo-600 bg-indigo-100 hover:bg-indigo-200 rounded-full p-0.5 transition-colors"><X size={12} /></button></span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><ClipboardList size={18} className="text-amber-500"/> Task Extractor (Groq)</h3>
                    <p className="text-xs text-slate-500 -mt-2">Runs silently after every call to detect follow-up action items.</p>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Groq API Key</label><input type="password" placeholder="gsk_..." value={groqExtractorKey} onChange={(e) => setGroqExtractorKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-400 font-mono tracking-widest" /></div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><Phone size={18} className="text-indigo-500"/> Voice Output (ElevenLabs)</h3>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">API Key</label><input type="password" value={elApiKey} onChange={(e) => setElApiKey(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono tracking-widest" /></div>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Voice ID</label><input type="text" value={elVoiceId} onChange={(e) => setElVoiceId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono" /></div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b border-slate-100 pb-3"><Globe size={18} className="text-indigo-500"/> Telephony (Twilio)</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Account SID</label><input type="text" value={twilioSid} onChange={(e) => setTwilioSid(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono" /></div>
                      <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Auth Token</label><input type="password" value={twilioToken} onChange={(e) => setTwilioToken(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono tracking-widest" /></div>
                    </div>
                    <div><label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 block">Twilio Phone Number</label><input type="text" placeholder="+1234567890" value={twilioFrom} onChange={(e) => setTwilioFrom(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono" /></div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">System Public URL<button onClick={() => { setPublicUrl(window.location.origin); showSuccess("URL detected!"); }} className="text-indigo-600 hover:text-indigo-800 normal-case bg-indigo-50 px-2 py-0.5 rounded-md">Auto-detect</button></label>
                      <input type="text" placeholder="https://..." value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-mono" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* Bulk Import Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-8 w-full max-w-2xl shadow-2xl relative">
            <button onClick={() => !bulkProgress && setShowBulkModal(false)} disabled={!!bulkProgress} className="absolute top-6 right-6 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"><X size={20} /></button>
            <h2 className="text-xl font-bold text-slate-800 mb-2 flex items-center gap-3"><UploadCloud size={24} className="text-indigo-600" /> Bulk Import Knowledge Base</h2>
            <p className="text-sm text-slate-500 mb-8">Paste a spreadsheet directly to give your agent instant context.</p>
            <div className="space-y-6">
              <div className="text-sm text-slate-600 bg-indigo-50/50 border border-indigo-100 p-4 rounded-xl">
                Copy rows directly from Excel or Google Sheets. Columns must be ordered:<br/>
                <strong className="text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded mr-1 inline-block mt-2">Category</strong>
                <strong className="text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded mr-1 inline-block mt-2">Topic</strong>
                <strong className="text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded inline-block mt-2">Details</strong>
              </div>
              <textarea value={bulkInput} onChange={(e) => setBulkInput(e.target.value)} disabled={!!bulkProgress} placeholder={"Pricing\tRefunds\tNo refunds allowed after 30 days...\nSupport\tHours\tWe are open 9am to 5pm..."} className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm font-mono min-h-[240px] outline-none focus:ring-2 focus:ring-indigo-500 resize-none disabled:opacity-50" />
              {bulkProgress ? (
                <div className="p-5 bg-indigo-50 rounded-xl border border-indigo-100">
                  <div className="flex justify-between text-xs font-bold text-indigo-700 mb-3 uppercase tracking-wider">
                    <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> {bulkProgress.status}</span>
                    <span>{bulkProgress.total > 0 ? `${bulkProgress.current} / ${bulkProgress.total}` : ''}</span>
                  </div>
                  {bulkProgress.total > 0 && <div className="w-full bg-indigo-200/50 rounded-full h-2 overflow-hidden"><div className="bg-indigo-600 h-full transition-all duration-300 ease-out" style={{ width: `${(bulkProgress.current / bulkProgress.total) * 100}%` }} /></div>}
                </div>
              ) : (
                <button onClick={handleBulkImport} disabled={!bulkInput.trim()} className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold py-4 rounded-xl transition-all text-sm shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2"><UploadCloud size={18} /> Process & Save to Database</button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}