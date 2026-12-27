import type { PublicationStatus } from "@/lib/domain/types";

export interface AgreementDocument {
  id: string | null;
  version: string;
  title: string;
  body: string;
  isBinding: boolean;
  publicationStatus: PublicationStatus;
}

export interface AgreementAcceptance {
  agreementId: string;
  acceptedAt: string;
}

export const PROVISIONAL_AGREEMENT_DEFAULT: AgreementDocument = {
  id: null,
  version: "0.1-provisional",
  title: "Competition rules and privacy notice",
  isBinding: false,
  publicationStatus: "draft",
  body: [
    "Ross Tech Club operates this platform. This is not an official University of Michigan information system or UMich SSO. Verifying an @umich.edu email does not verify Ross enrollment.",
    "We use your name, verified email, degree program and any graduation year or industry information you provide to operate the competition. If you upload a résumé, only you and authorized organizers can access it. It is never shown in teammate discovery.",
    "You may add skills, interests, experience and a short team-finding bio. Do not include student IDs, résumés or other sensitive personal information in those fields.",
    "Teammate discovery is opt-in. If you opt in, verified participants can see your name, program, bio and skills in the directory. Your email is not listed in the directory.",
    "Competition teams have four members. Teams with one-year master's students need at least two MBA students. RSVPing on MaizePages does not register your team for the competition.",
    "Organizers have not approved the binding participation and IP terms yet. You can make a profile and form a team when team features are available, but neither confirms competition registration.",
  ].join("\n\n"),
};
