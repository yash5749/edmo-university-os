'use client';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '');
const UNIVERSITY_SLUG = 'northstar-university';
type Citation = { sourceId: string; chunkId: string; title: string; sourceUrl?: string | null };
type ChatMessage = { role: 'student' | 'assistant'; content: string; citations?: Citation[] };
type Session = { conversationId: string; sessionToken: string; institution: { name: string; slug: string }; greeting: string };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(API_BASE + path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.message;
    throw new Error(typeof message === 'string' ? message : Array.isArray(message) ? message.join(', ') : 'Request failed.');
  }
  return payload as T;
}

export default function StudentChat() {
  const [session, setSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [showInquiry, setShowInquiry] = useState(false);
  const [inquiry, setInquiry] = useState({ fullName: '', email: '', phone: '', programmeCode: '', question: '' });
  const [inquiryResult, setInquiryResult] = useState('');

  const start = useCallback(async () => {
    setStarting(true); setError(''); setInquiryResult(''); setShowInquiry(false);
    try {
      const created = await request<Session>('/student-engagement/institutions/' + UNIVERSITY_SLUG + '/conversations', { method: 'POST' });
      setSession(created);
      setMessages([{ role: 'assistant', content: created.greeting }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to start a chat.');
    } finally { setStarting(false); }
  }, []);

  useEffect(() => { void start(); }, [start]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !draft.trim() || sending) return;
    const question = draft.trim();
    setDraft('');
    setError('');
    setMessages((previous) => [...previous, { role: 'student', content: question }]);
    setSending(true);
    try {
      const result = await request<{ answer: string; citations: Citation[] }>(
        '/student-engagement/conversations/' + session.conversationId + '/messages',
        { method: 'POST', headers: { 'x-student-session-token': session.sessionToken }, body: JSON.stringify({ message: question }) },
      );
      setMessages((previous) => [...previous, { role: 'assistant', content: result.answer, citations: result.citations }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send your message.');
      setMessages((previous) => previous.slice(0, -1));
      setDraft(question);
    } finally { setSending(false); }
  }

  async function submitInquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setSending(true); setError(''); setInquiryResult('');
    try {
      const result = await request<{ message: string; deduplicated: boolean }>(
        '/student-engagement/conversations/' + session.conversationId + '/inquiry',
        { method: 'POST', headers: { 'x-student-session-token': session.sessionToken }, body: JSON.stringify(inquiry) },
      );
      setInquiryResult(result.message + (result.deduplicated ? ' Your existing inquiry was matched.' : ''));
      setShowInquiry(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit your inquiry.');
    } finally { setSending(false); }
  }

  return (
    <main className="se-student-shell">
      <header className="se-student-header">
        <a className="se-brand" href="/"><span className="se-brand-mark">E</span><span>edmo<span className="se-brand-dot">.</span><small>UNIVERSITY OS</small></span></a>
        <span className="se-demo-chip"><i />Northstar demo university</span>
      </header>
      <section className="se-chat-layout">
        <aside className="se-chat-aside">
          <div className="se-kicker">STUDENT SUPPORT</div>
          <h1>Find your next step.</h1>
          <p>Ask about programmes, admissions requirements and application information from the university knowledge base.</p>
          <div className="se-aside-rule"/>
          <div className="se-assurance"><span>01</span><div><strong>Grounded answers</strong><small>Responses use indexed university sources and show citations.</small></div></div>
          <div className="se-assurance"><span>02</span><div><strong>Honest uncertainty</strong><small>When the information is missing, the assistant will say so.</small></div></div>
          <div className="se-assurance"><span>03</span><div><strong>Human follow-up</strong><small>Submit an inquiry when you need a counsellor.</small></div></div>
          <div className="se-demo-warning">Prototype only. Northstar University and the admissions information in this demo are fictional.</div>
        </aside>
        <section className="se-chat-card">
          <div className="se-chat-top">
            <div className="se-bot-avatar">N</div>
            <div><strong>{session?.institution.name ?? 'University assistant'}</strong><small><i/> Admissions information assistant</small></div>
            <button type="button" onClick={() => void start()} disabled={starting || sending}>New chat</button>
          </div>
          <div className="se-chat-messages" aria-live="polite">
            {starting ? <div className="se-chat-empty">Connecting to university information…</div> : null}
            {messages.map((message, index) => (
              <article className={'se-message ' + message.role} key={index}>
                <span className="se-message-avatar">{message.role === 'assistant' ? 'N' : 'Y'}</span>
                <div className="se-message-body">
                  <div className="se-message-label">{message.role === 'assistant' ? 'UNIVERSITY ASSISTANT' : 'YOU'}</div>
                  <p>{message.content}</p>
                  {message.citations?.length ? <div className="se-citations"><small>Sources used</small>{message.citations.map((citation) => (
                    <div className="se-citation" key={citation.chunkId}><span>↳</span><span>{citation.title}</span>{citation.sourceUrl ? <a href={citation.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a> : null}</div>
                  ))}</div> : null}
                </div>
              </article>
            ))}
            {sending ? <div className="se-thinking"><span/><span/><span/> Finding university information…</div> : null}
          </div>
          {error ? <div className="se-inline-error" role="alert">{error}</div> : null}
          {inquiryResult ? <div className="se-inline-success" role="status">{inquiryResult}</div> : null}
          <form className="se-chat-compose" onSubmit={send}>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about programmes, deadlines or requirements…" rows={2} maxLength={2000} disabled={!session || sending || starting}/>
            <div><small>Use official university information for final decisions.</small><button type="submit" disabled={!session || !draft.trim() || sending}>Send question ↑</button></div>
          </form>
          <div className="se-chat-help"><span>Need a person?</span><button type="button" onClick={() => setShowInquiry((value) => !value)}>Request an admissions counsellor</button></div>
          {showInquiry ? (
            <form className="se-inquiry-form" onSubmit={submitInquiry}>
              <div className="se-inquiry-title"><strong>Request a counsellor follow-up</strong><button type="button" onClick={() => setShowInquiry(false)}>×</button></div>
              <div className="se-form-grid">
                <input required minLength={2} placeholder="Full name" value={inquiry.fullName} onChange={(event) => setInquiry({ ...inquiry, fullName: event.target.value })}/>
                <input required type="email" placeholder="Email address" value={inquiry.email} onChange={(event) => setInquiry({ ...inquiry, email: event.target.value })}/>
                <input placeholder="Phone (optional)" value={inquiry.phone} onChange={(event) => setInquiry({ ...inquiry, phone: event.target.value })}/>
                <select value={inquiry.programmeCode} onChange={(event) => setInquiry({ ...inquiry, programmeCode: event.target.value })}><option value="">Programme of interest (optional)</option><option value="BS-CS">Computer Science</option><option value="BS-DS">Data Science</option><option value="BBA">Business Administration</option></select>
              </div>
              <textarea required minLength={5} rows={3} placeholder="What would you like help with?" value={inquiry.question} onChange={(event) => setInquiry({ ...inquiry, question: event.target.value })}/>
              <button type="submit" disabled={sending || !session}>Send inquiry to counsellor</button>
            </form>
          ) : null}
        </section>
      </section>
      <footer className="se-student-footer">EDMO University OS · Student engagement prototype · No real university affiliation</footer>
    </main>
  );
}
