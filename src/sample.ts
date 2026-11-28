// Fictional interviews used for the demo. All names, places and numbers are invented.
// The three interviews share people and places on purpose, so the demo can show that
// the same person gets the same placeholder in every interview.
export const SAMPLE_TRANSCRIPT = `Interviewer: Thanks for joining. Can you tell me about your first year as a nurse?

Participant: Sure. I'm Hannah Okafor, I started at St. Brigid's Hospital in Leeds right after graduating from Northbridge University. My ward manager, Gary Whitfield, put me straight on nights because we were short-staffed.

Interviewer: How did that feel?

Participant: Honestly, terrifying. On my third shift a patient on Ward 7 deteriorated and the only senior nurse, Priya Nair, was stuck in A&E. I called her on 07700 900123 and she talked me through it. After that I stopped sleeping properly.

Interviewer: Did anyone support you?

Participant: My friend Tom Reyes from the Leeds Nursing Collective set up a WhatsApp group for new starters. That group saved me. The hospital's wellbeing service only had one counsellor, and the waiting list was six weeks. I emailed hannah.okafor@stbrigids.nhs.uk asking for help and never got a reply.

Interviewer: What would you change for next year's graduates?

Participant: Protected supervision for the first three months, and not putting newly qualified nurses on nights alone. Gary said it was policy, but at Riverside General they do it differently and their retention is much better.`;

const INTERVIEW_2 = `Interviewer: You've been at the hospital a few years now. What is it like supervising new starters?

Participant: I'm Daniel Kowalski, staff nurse on Ward 7 at St. Brigid's Hospital for four years. On paper I mentor two newly qualified nurses, but I'm also in charge of the shift, so the mentoring happens in the corridor.

Interviewer: Can you give an example?

Participant: Last winter Hannah Okafor was on nights with me and I barely saw her for six hours. Gary Whitfield, our ward manager, says the rota is set centrally and he can't protect mentoring time. I don't blame her for struggling.

Interviewer: What helps?

Participant: Priya Nair started a fifteen-minute huddle at the start of each night shift. It sounds small, but people actually ask questions there. I'd also love a proper preceptorship like they have at Riverside General.

Interviewer: Anything else?

Participant: Staff ID 4471982 was flagged for overtime eleven times in October. That's me. The overtime is not a choice.`;

const INTERVIEW_3 = `Interviewer: You left the ward last spring. What made you decide to go?

Participant: I'm Aisha Rahman. I worked at St. Brigid's Hospital for two years and moved to Riverside General in York in April. The work itself I loved. The nights alone in my first year were what broke me.

Interviewer: What is different where you are now?

Participant: Every new nurse gets a named supervisor for twelve weeks and is never the only registered nurse on a night shift. My supervisor, Marcus Bell, checks in weekly even now. Nobody burns out quietly.

Interviewer: Did you raise concerns before leaving?

Participant: Twice, with Gary Whitfield, and once by email to the wellbeing service at wellbeing@stbrigids.nhs.uk. The answer was always staffing. I still talk to Priya Nair; she is the reason half of us lasted as long as we did.

Interviewer: What would bring people like you back?

Participant: Protected supervision, honest rotas, and a wellbeing service that answers within a week, not six.`;

export interface SampleInterview {
  label: string;
  title: string;
  text: string;
}

export const SAMPLE_INTERVIEWS: SampleInterview[] = [
  { label: 'P1', title: 'First-year nurse', text: SAMPLE_TRANSCRIPT },
  { label: 'P2', title: 'Ward mentor', text: INTERVIEW_2 },
  { label: 'P3', title: 'Nurse who left', text: INTERVIEW_3 },
];
