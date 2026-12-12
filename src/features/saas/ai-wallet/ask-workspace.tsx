"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Button, Card, DetailList, Notice } from "@/components/ui";
import { redactAiCredentials } from "@/lib/saas/ai-runtime";
import { EmployeeAccessStatus } from "./access-status";
import { EmployeeWalletSummary } from "./employee-wallet";
import { canUseEmployeeWallet, formatWalletDecimal, requiresWalletApproval, type EmployeeAccessActionState,
  type EmployeeAccessRequest, type EmployeeWallet } from "./model";

type AskAnswer = { kind: "answer"; text: string; chargeCredits: string; chargeGbp: string; remainingCredits: string };
type AskEstimate = { kind: "confirm"; text?: string; estimateCredits: string; estimateGbp: string; quoteToken: string };
type AskBlocked = { kind: "blocked"; text?: string; reason?: string };
type Attempt = { id: string; prompt: string };
type Turn = { id: string; question: string; answer: AskAnswer };

const draftFallback = new Map<string, string>();
const draftEvents = new EventTarget();
const emptyDraft = () => "";

function useWalletDraft(key: string) {
  const scope = "flowgrithm-wallet-draft:" + key;
  const subscribe = useCallback((listener: () => void) => {
    draftEvents.addEventListener(scope, listener);
    return () => draftEvents.removeEventListener(scope, listener);
  }, [scope]);
  const getDraft = useCallback(() => {
    try { return sessionStorage.getItem(scope) ?? draftFallback.get(scope) ?? ""; }
    catch { return draftFallback.get(scope) ?? ""; }
  }, [scope]);

  function save(value: string) {
    const safe = redactAiCredentials(value);
    if (safe) draftFallback.set(scope, safe);
    else draftFallback.delete(scope);
    try {
      if (safe) sessionStorage.setItem(scope, safe);
      else sessionStorage.removeItem(scope);
    } catch { /* Keep a draft in memory if the browser blocks storage. */ }
    draftEvents.dispatchEvent(new Event(scope));
  }

  return [useSyncExternalStore(subscribe, getDraft, emptyDraft), save] as const;
}

function decodeResult(value: unknown): AskAnswer | AskEstimate | AskBlocked | null {
  if (!value || typeof value !== "object" || !("kind" in value)) return null;
  if (value.kind === "answer" && "text" in value && typeof value.text === "string"
    && "chargeCredits" in value && typeof value.chargeCredits === "string"
    && "chargeGbp" in value && typeof value.chargeGbp === "string"
    && "remainingCredits" in value && typeof value.remainingCredits === "string") {
    return { kind: "answer", text: value.text, chargeCredits: value.chargeCredits, chargeGbp: value.chargeGbp, remainingCredits: value.remainingCredits };
  }
  if (value.kind === "confirm" && "estimateCredits" in value && typeof value.estimateCredits === "string"
    && "estimateGbp" in value && typeof value.estimateGbp === "string"
    && "quoteToken" in value && typeof value.quoteToken === "string" && value.quoteToken.length > 0) {
    return { kind: "confirm", estimateCredits: value.estimateCredits, estimateGbp: value.estimateGbp, quoteToken: value.quoteToken,
      text: "text" in value && typeof value.text === "string" ? value.text : undefined };
  }
  if (value.kind === "blocked") return {
    kind: "blocked", text: "text" in value && typeof value.text === "string" ? value.text : undefined,
    reason: "reason" in value && typeof value.reason === "string" ? value.reason : undefined,
  };
  return null;
}

function cost(credits: string, gbp: string) {
  return `${formatWalletDecimal(credits)} credits (${formatWalletDecimal(gbp, true)})`;
}

export function WalletAskWorkspace({ projectId, userId, wallet, request, requestAccess, testMode }: {
  projectId: string;
  userId: string;
  wallet: EmployeeWallet | null;
  request: EmployeeAccessRequest | null;
  requestAccess: () => Promise<EmployeeAccessActionState>;
  testMode: boolean;
}) {
  const router = useRouter();
  const [question, setQuestion] = useWalletDraft(userId + ":" + projectId);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [estimate, setEstimate] = useState<(AskEstimate & { attempt: Attempt }) | null>(null);
  const [blocked, setBlocked] = useState<AskBlocked | null>(null);
  const [running, setRunning] = useState(false);
  const inFlight = useRef(false);
  const retry = useRef<Attempt | null>(null);
  const reason = wallet?.access_status;
  const possible = !!reason && canUseEmployeeWallet(reason);
  const approvalRequired = !!reason && requiresWalletApproval(reason);
  const canSend = testMode && possible;
  const base = `/app/projects/${projectId}`;

  async function send(confirmed = false) {
    const prompt = question.trim();
    if (!canSend || !prompt || inFlight.current) return;
    if (confirmed && (!estimate || estimate.attempt.prompt !== prompt)) return;
    const attempt = estimate?.attempt.prompt === prompt ? estimate.attempt
      : retry.current?.prompt === prompt ? retry.current : { id: crypto.randomUUID(), prompt };
    retry.current = attempt;
    inFlight.current = true;
    setRunning(true);
    setBlocked(null);
    try {
      const response = await fetch("/api/ai/wallet-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, requestId: attempt.id, prompt,
          ...(confirmed && estimate ? { confirmed: true, quoteToken: estimate.quoteToken } : {}),
        }),
      });
      const result = decodeResult(await response.json());
      if (!result) throw new Error("Unavailable response");
      if (result.kind === "answer") {
        setTurns(previous => [...previous, { id: attempt.id, question: attempt.prompt, answer: result }]);
        setQuestion("");
        setEstimate(null);
        retry.current = null;
        router.refresh();
      } else if (result.kind === "confirm") {
        setEstimate({ ...result, attempt });
      } else {
        setBlocked(result);
        setEstimate(null);
        router.refresh();
      }
    } catch {
      setBlocked({ kind: "blocked", text: "The request could not be verified. Your question is still in the composer." });
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  }

  function changeDraft(value: string) {
    setQuestion(value);
    setEstimate(null);
    setBlocked(null);
    retry.current = null;
  }

  return <div className="stack min-w-0">
    {wallet && reason !== "access_disabled" && <Card title="AI wallet"><EmployeeWalletSummary wallet={wallet} /></Card>}
    <EmployeeAccessStatus request={request} requestAccess={requestAccess} approvalRequired={approvalRequired}
      spendingLimit={reason === "spending_limit_reached"} restoredAccess={possible} />
    {!wallet ? <Notice title="AI wallet unavailable">Continue in your authorised manual workspace.</Notice>
      : reason === "access_disabled" ? <Notice title="Ask Flowgrithm is inactive">Your company administrator manages AI access for this workspace.</Notice>
        : !testMode ? <Notice title="Ask Flowgrithm is unavailable">Continue in your authorised manual workspace.</Notice>
          : <Notice title="Local billing test mode">Test requests use deterministic responses and an isolated wallet.</Notice>}
    {blocked && !approvalRequired && <Notice title="Request unavailable" tone="warning">{blocked.text ?? "Review your wallet and try again."}</Notice>}
    <Card title="Conversation">
      <div className="stack">
        {turns.length > 0 && <div aria-live="polite" className="stack">
          {turns.map(turn => <DetailList key={turn.id} label="Ask response" items={[
            { label: "Question", value: turn.question }, { label: "Response", value: turn.answer.text },
            { label: "Cost", value: cost(turn.answer.chargeCredits, turn.answer.chargeGbp) },
            { label: "Remaining company balance", value: formatWalletDecimal(turn.answer.remainingCredits) + " credits" },
          ]} />)}
        </div>}
        {estimate && <div className="stack rounded-xl border border-[var(--brand-border)] bg-[var(--brand-tint)] p-3" aria-live="polite">
          <DetailList label="Request estimate" items={[
            { label: "Estimated cost", value: cost(estimate.estimateCredits, estimate.estimateGbp) },
            ...(estimate.text ? [{ label: "Request", value: estimate.text }] : []),
          ]} />
          <div className="actions">
            <Button onClick={() => void send(true)} disabled={running || !canSend}>Confirm and send</Button>
            <Button variant="secondary" onClick={() => { setEstimate(null); retry.current = null; }} disabled={running}>Cancel estimate</Button>
          </div>
        </div>}
        <form className="stack rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3" onSubmit={event => { event.preventDefault(); void send(); }}>
          <label className="field">
            <span>Ask a question</span>
            <textarea value={question} maxLength={500} rows={4} disabled={running}
              onChange={event => changeDraft(event.currentTarget.value)} />
          </label>
          <div className="actions">
            <Button type="submit" disabled={running || !canSend || !question.trim() || !!estimate}>{running ? "Sending" : "Send"}</Button>
            <Link className="button button-secondary" href={base}>Continue manually</Link>
          </div>
        </form>
      </div>
    </Card>
  </div>;
}
