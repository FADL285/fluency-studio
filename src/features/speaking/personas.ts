import { Briefcase, Coffee, GraduationCap, Smile } from "lucide-react";
import type { SpeakingPersonaId } from "@/lib/speaking/types";
import type { AccentPreference } from "@/lib/types/domain";

/** Someone the learner can talk to. The coach's own instructions stay on the server. */
export interface SpeakingPartner {
  id: SpeakingPersonaId;
  /** What the learner picks from. */
  label: string;
  /** The topic that a saved conversation carries. */
  topic: string;
  subtitleAr: string;
  accent: AccentPreference;
  greeting: string;
  icon: typeof Smile;
}

export const SPEAKING_PARTNERS: SpeakingPartner[] = [
  {
    id: "casual_friend",
    label: "A friend",
    topic: "Casual Native Friend",
    subtitleAr: "كلام يومي عادي",
    accent: "US",
    greeting:
      "Hey! Good to catch up — how has your week been going so far? Anything fun or chaotic happening lately?",
    icon: Smile,
  },
  {
    id: "everyday_life",
    label: "Everyday life",
    topic: "Everyday Life",
    subtitleAr: "سفر ومطاعم ومواقف كل يوم",
    accent: "UK",
    greeting:
      "Hi there! Imagine we just met at a busy coworking cafe in London — what brings you to this neighborhood today?",
    icon: Coffee,
  },
  {
    id: "swe_interviewer",
    label: "Job interview",
    topic: "Senior Software Engineer Interviewer",
    subtitleAr: "انترفيو Software Engineer",
    accent: "US",
    greeting:
      "Thanks for joining today! To kick things off, tell me about a tricky bottleneck or architecture tradeoff you navigated recently.",
    icon: Briefcase,
  },
  {
    id: "ielts_examiner",
    label: "IELTS examiner",
    topic: "IELTS Speaking Examiner",
    subtitleAr: "أسئلة امتحان الـ IELTS",
    accent: "UK",
    greeting:
      "Good morning. Let's start with Part 1 of the speaking test. Can you tell me about the area where you live and what you like most about it?",
    icon: GraduationCap,
  },
];

export function findPartner(id: string | null | undefined): SpeakingPartner {
  return SPEAKING_PARTNERS.find((partner) => partner.id === id) ?? SPEAKING_PARTNERS[0];
}
