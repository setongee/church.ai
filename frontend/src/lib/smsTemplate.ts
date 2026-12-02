// The wording of the SMS invitations an event sends. Kept in step with renderTemplate on the server.
export type SmsWording = { invite: string; dayBefore: string; sameDay: string };

export const SMS_FIELDS: { key: keyof SmsWording; label: string; hint: string }[] = [
  { key: "invite", label: "The invitation", hint: "Goes out as soon as someone asks the bot to invite people (or at the time an admin picks)." },
  { key: "dayBefore", label: "Reminder the evening before", hint: "Sent the day before the service or event." },
  { key: "sameDay", label: "Reminder on the morning", hint: "Sent on the day itself." },
];

export const SMS_PLACEHOLDERS: { token: string; means: string }[] = [
  { token: "{name}", means: "the person’s name (“friend” if unknown)" },
  { token: "{title}", means: "the event or service name" },
  { token: "{when}", means: "the day and time, e.g. Wednesday 2 Dec at 6pm" },
  { token: "{day}", means: "the day only" },
  { token: "{time}", means: "the time" },
  { token: "{location}", means: "where" },
  { token: "{from}", means: "who invited them (first name)" },
  { token: "{church}", means: "the church name" },
];

export const SUGGESTED: SmsWording = {
  invite: "Hi {name}, I am inviting you to {title} on {when}, {location}. You are most welcome! From {from} ({church}).",
  dayBefore: "Hi {name}, a gentle reminder: {title} is tomorrow, {when}, {location}. {from} is looking forward to seeing you!",
  sameDay: "Good morning {name}! {title} is today, {when}, {location}. See you there! - {from}",
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// What the text would look like, with a sample name. `date` is YYYY-MM-DD.
export function renderSms(template: string, e: { title: string; date: string; time: string; location: string }, church = ""): string {
  const d = e.date ? new Date(`${e.date}T12:00:00Z`) : null;
  const day = d ? `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : "";
  const vars: Record<string, string> = { name: "Adeola", title: e.title || "the service", day, when: `${day}${e.time ? ` at ${e.time}` : ""}`.trim(), time: e.time, location: e.location, from: "Pastor Ade", church };
  return template
    .replace(/\{(name|title|day|when|time|location|from|church)\}/gi, (_, k: string) => vars[k.toLowerCase()])
    .replace(/\(\s*\)/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/,(\s*,)+/g, ",")
    .trim()
    .slice(0, 320);
}
