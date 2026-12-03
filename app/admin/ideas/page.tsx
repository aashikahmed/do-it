import Link from "next/link";
import { Suspense } from "react";
import { getIdeas } from "@/lib/admin";
import { ago, dateTime } from "@/lib/admin-format";
import { Card, PageTitle, Row, Skeleton } from "../ui";

export const metadata = { title: "Ideas" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton rows={2} />}>
      <Ideas />
    </Suspense>
  );
}

async function Ideas() {
  const { tz, now, suggestions, started, funnel, mostViewed } = await getIdeas();
  const steps = [
    { label: "Opened Explore", n: funnel.opened },
    { label: "Looked at an idea", n: funnel.looked },
    { label: "Started a pact from one", n: funnel.started },
  ];
  const top = Math.max(1, ...steps.map((s) => s.n));
  return (
    <>
      <PageTitle>Ideas</PageTitle>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
        <Card>
          <h2 className="text-[18px] font-bold">Explore, last 30 days</h2>
          <p className="mb-3 text-[14px] text-ink-2">People, signed in. Counting started on 4 December 2026.</p>
          <div className="space-y-2.5">
            {steps.map((s) => (
              <div key={s.label}>
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span>{s.label}</span>
                  <span className="tnum font-bold">{s.n}</span>
                </div>
                <div className="mt-1 h-2.5 rounded-full bg-mist">
                  <div className="h-full rounded-full bg-blue" style={{ width: `${(s.n / top) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className="mb-2 text-[18px] font-bold">Most looked at, last 30 days</h2>
          {mostViewed.length === 0 ? (
            <p className="text-ink-2">Nobody has opened an idea yet.</p>
          ) : (
            mostViewed.map((m) => (
              <Row key={m.id} label={m.title}>
                {m.people}
                {m.started ? <span className="font-semibold text-ink-3"> · {m.started} started</span> : null}
              </Row>
            ))
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-[18px] font-bold">Suggested</h2>
          {suggestions.length === 0 ? (
            <p className="text-ink-2">Nothing yet. It comes from &ldquo;Missing something?&rdquo; in Explore.</p>
          ) : (
            <ul className="space-y-3">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <p className="font-bold break-words">{s.text}</p>
                  <p className="text-[14px] text-ink-2">
                    {s.whoId ? <Link href={`/admin/people/${s.whoId}`}>{s.who}</Link> : s.who}, <span title={dateTime(s.at, tz)}>{ago(s.at, now) || dateTime(s.at, tz)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-[18px] font-bold">Pacts started from an idea</h2>
          {started.length === 0 ? <p className="text-ink-2">None yet.</p> : started.map((s) => <Row key={s.id} label={s.title}>{s.n}</Row>)}
        </Card>
      </div>
    </>
  );
}
