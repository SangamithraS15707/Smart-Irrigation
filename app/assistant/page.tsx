"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import AppIcon from "../../components/AppIcon";
import AppShell from "../../components/AppShell";
import Loader from "../../components/Loader";
import { usePreferences } from "../../components/PreferencesProvider";
import { apiRequest, clearToken, getToken, type Farmer, type Field, type FieldAssistantResponse, type FieldChatMessage, type TranslationResponse } from "../../lib/api";

const Mascot = dynamic(() => import("../../components/Mascot"), { ssr: false });
const suggestedPrompts = ["Should I irrigate today?", "Why is the need High?", "How much water?"];

type SpeechRecognitionLike = {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

function MessageText({ content }: { content: string }) {
  return (
    <div className="assistant-message-text">
      {content.split("\n").map((line, index) => {
        const bullet = line.match(/^\s*[-*]\s+(.+)/);
        if (bullet) {
          return <div className="assistant-bullet" key={`${index}-${line}`}><span aria-hidden="true">•</span><span>{bullet[1]}</span></div>;
        }
        return <p key={`${index}-${line}`}>{line || <br />}</p>;
      })}
    </div>
  );
}

export default function AssistantPage() {
  const router = useRouter();
  const { language } = usePreferences();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [fieldId, setFieldId] = useState<number | null>(null);
  const [messages, setMessages] = useState<FieldChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const assistantMessagesRef = useRef<FieldChatMessage[]>([]);

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
    let active = true;
    Promise.all([apiRequest<Farmer>("/auth/me"), apiRequest<Field[]>("/fields")])
      .then(([profile, savedFields]) => {
        if (!active) return;
        setFarmer(profile);
        setFields(savedFields);
        setFieldId(savedFields[0]?.id ?? null);
      })
      .catch((requestError) => {
        if (!active) return;
        if (requestError instanceof Error && /token|authentication/i.test(requestError.message)) {
          clearToken();
          router.replace("/login");
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load the assistant.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  }, [messages, sending]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (!fieldId || !question || sending) return;
    const userMessage: FieldChatMessage = { role: "user", content: question };
    setInput("");
    setSending(true);
    setError("");
    try {
      const sourceLanguageCode = language === "Hindi" ? "hi-IN" : language === "Kannada" ? "kn-IN" : "en-IN";
      const assistantQuestion = language === "English"
        ? question
        : (await apiRequest<TranslationResponse>("/translate", {
            method: "POST",
            body: JSON.stringify({
              input: question,
              source_language_code: sourceLanguageCode,
              target_language_code: "en-IN",
            }),
          })).translated_text;
      const conversation: FieldChatMessage[] = [
        ...assistantMessagesRef.current,
        { role: "user" as const, content: assistantQuestion },
      ].slice(-12);
      if (conversation[0]?.role === "model") conversation.shift();
      const response = await apiRequest<FieldAssistantResponse>("/irrigation-assistant", {
        method: "POST",
        body: JSON.stringify({ field_id: fieldId, messages: conversation }),
      });
      let localizedAnswer = response.answer;
      if (language !== "English") {
        localizedAnswer = (await apiRequest<TranslationResponse>("/translate", {
          method: "POST",
          body: JSON.stringify({
            input: response.answer,
            source_language_code: "en-IN",
            target_language_code: sourceLanguageCode,
          }),
        })).translated_text;
      }
      assistantMessagesRef.current = [
        ...conversation,
        { role: "model" as const, content: response.answer },
      ].slice(-12);
      setMessages((current) => [...current, userMessage, { role: "model", content: localizedAnswer }]);
    } catch (requestError) {
      setInput(question);
      setError(requestError instanceof Error ? requestError.message : "The assistant could not respond.");
    } finally {
      setSending(false);
    }
  }

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognition = (window as SpeechWindow).SpeechRecognition
      || (window as SpeechWindow).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input is not supported by this browser. You can still type your question.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = language === "Hindi" ? "hi-IN" : language === "Kannada" ? "kn-IN" : "en-IN";
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
    };
    recognition.onerror = (event) => {
      setError(`Voice input failed (${event.error}). Check microphone permission and try again.`);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    recognition.start();
  }

  function speakAnswer(content: string) {
    if (!("speechSynthesis" in window)) {
      setError("Read-aloud is not supported by this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(content);
    utterance.lang = language === "Hindi" ? "hi-IN" : language === "Kannada" ? "kn-IN" : "en-IN";
    utterance.onerror = () => setError("Read-aloud could not start. Check that your browser has a voice for this language.");
    window.speechSynthesis.speak(utterance);
  }

  useEffect(() => () => {
    recognitionRef.current?.stop();
    window.speechSynthesis?.cancel();
  }, []);

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-background"><Loader label="Loading AI assistant..." /></main>;

  const selectedField = fields.find((field) => field.id === fieldId);

  return (
    <AppShell title="AI assistant" eyebrow="Field guidance" farmerName={farmer?.name}>
      <div className="welcome-row">
        <div className="assistant-welcome">
          <Mascot size={92} mood="dance" />
          <div><p>Your field companion</p><h2>Meet Kisan Mitra.</h2></div>
        </div>
        <select className="secondary-button" value={fieldId ?? ""} onChange={(event) => {         setFieldId(Number(event.target.value)); setMessages([]); assistantMessagesRef.current = []; }}>
          {fields.map((field) => <option key={field.id} value={field.id}>{field.field_name}</option>)}
        </select>
      </div>
      {fields.length === 0 ? (
        <section className="content-panel"><div className="empty-panel empty-field-state"><Mascot size={110} mood="idle" /><span>Register a field before starting a conversation with Kisan Mitra.</span></div></section>
      ) : (
        <section className="content-panel assistant-chat">
          <div className="section-heading">
            <div className="assistant-chat__heading">
              <span className="assistant-avatar"><Mascot size={50} mood="idle" /></span>
              <div><h2>Kisan Mitra</h2><p>{selectedField?.field_name} · {selectedField?.crop} · {selectedField?.location}</p></div>
            </div>
            <span className="status-pill">Live context</span>
          </div>
          <div className="assistant-chat__messages" aria-live="polite">
            {messages.length === 0 ? (
              <div className="assistant-chat__empty">
                <Mascot size={150} mood="idle" />
                <p>Ask Kisan Mitra about moisture, irrigation timing, or field conditions.</p>
                <div className="assistant-prompts">
                  {suggestedPrompts.map((prompt) => <button key={prompt} type="button" className="chip" onClick={() => setInput(prompt)}>{prompt}</button>)}
                </div>
              </div>
            ) : messages.map((message, index) => (
              <motion.div
                key={`${index}-${message.role}`}
                className={`assistant-message assistant-message--${message.role}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 280, damping: 26 }}
              >
                {message.role === "model" && <span className="assistant-avatar assistant-avatar--small"><Mascot size={36} mood="idle" /></span>}
                <div className="assistant-message__bubble">{message.role === "model" ? <MessageText content={message.content} /> : message.content}</div>
                {message.role === "model" && <button type="button" className="secondary-button" onClick={() => speakAnswer(message.content)} aria-label="Read this answer aloud">Read aloud</button>}
              </motion.div>
            ))}
            {sending && <div className="assistant-typing" role="status" aria-label="Kisan Mitra is typing"><span /><span /><span /></div>}
            <div ref={bottomRef} />
          </div>
          {error && <p role="alert" className="mt-3 text-xs text-[#9a5547]">{error}</p>}
          <form onSubmit={send} className="assistant-input-form">
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask Kisan Mitra about this field..." maxLength={1000} required />
            <button type="button" className="secondary-button" onClick={toggleVoiceInput} aria-pressed={listening} aria-label={listening ? "Stop voice input" : "Ask using voice"}>{listening ? "Listening..." : "Use voice"}</button>
            <button type="submit" className="primary-button" disabled={sending || !input.trim()}><AppIcon name="arrow" size={16} />Send</button>
          </form>
          <p className="mt-2 text-[10px] text-[#969b92]">Uses live field context. Verify prototype irrigation estimates against local conditions.</p>
        </section>
      )}
    </AppShell>
  );
}
