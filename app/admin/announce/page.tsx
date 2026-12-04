import { Suspense } from "react";
import { getAnnounce } from "@/lib/admin";
import { ago, dateTime } from "@/lib/admin-format";
import { Card, PageTitle, Skeleton } from "../ui";
import { AnnounceForm } from "./announce-form";
import { CancelScheduled } from "./cancel-scheduled";
import { LocalWhen } from "./local-when";

export const metadata = { title: "Announce" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton rows={2} />}>
      <Announce />
    </Suspense>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function Announce() {
  const a = await getAnnounce();
  return (
    <>
      <PageTitle>Announce</PageTitle>
      <p className="-mt-2 max-w-[640px] text-[16px] text-ink-2">
        One push to everyone with alerts on, for a new feature or a moment in the year. Send it to yourself first, then to everyone, now or at a time you pick. Keep it rare: every push spends a little of the
        attention reminders need.
      </p>
      <AnnounceForm audience={a.audience} myDevices={a.myDevices} />
      {a.scheduled.length > 0 && (
        <Card className="border-blue">
          <h2 className="mb-1 text-[18px] font-bold">Scheduled</h2>
          <ul className="divide-y divide-mist">
            {a.scheduled.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3.5">
                <div className="min-w-0 max-w-[560px]">
                  <p className="min-h-[22px] text-[15px] font-bold text-blue">
                    <LocalWhen iso={s.at} />
                  </p>
                  <p className="font-bold">{s.title}</p>
                  <p className="text-[15px] text-ink-2">{s.body}</p>
                  <p className="mt-1 text-[13px] text-ink-3">
                    opens {s.url}
                    {s.image ? " · with a picture" : ""} · goes to whoever has alerts on then
                  </p>
                </div>
                <CancelScheduled id={s.id} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <h2 className="mb-1 text-[18px] font-bold">Sent</h2>
        {a.sent.length === 0 ? (
          <p className="text-ink-2">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-mist">
            {a.sent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3.5">
                <div className="min-w-0 max-w-[560px]">
                  <p className="font-bold">{s.title}</p>
                  <p className="text-[15px] text-ink-2">{s.body}</p>
                  <p className="mt-1 text-[13px] text-ink-3">
                    <span title={dateTime(s.at, a.tz)}>{ago(s.at, a.now) || dateTime(s.at, a.tz)}</span> · opens {s.url}
                    {s.image ? " · with a picture" : ""}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-5 text-center">
                  <Stat label="Devices reached" value={`${s.sent}`} note={`${plural(s.people, "person", "people")}${s.failed ? `, ${s.failed} failed` : ""}`} />
                  <Stat label="Opened" value={`${s.opened}`} note={s.people ? `${Math.round((s.opened / s.people) * 100)}%` : ""} />
                  <Stat label="Started a pact" value={`${s.started}`} note="within 2 weeks" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <p className="tnum text-[26px] leading-none font-extrabold">{value}</p>
      <p className="mt-1 text-[13px] font-semibold text-ink-2">{label}</p>
      <p className="text-[12px] text-ink-3">{note}</p>
    </div>
  );
}
