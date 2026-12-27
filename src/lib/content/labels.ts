import type { AnnouncementAudience, PublicationStatus, SponsorTier } from "@/lib/domain/types";

export const sponsorTierLabels: Record<SponsorTier, string> = {
  technology_partner: "Technology Partner",
  title: "Title Sponsor",
  gold: "Gold Sponsor",
  silver: "Silver Sponsor",
  supporting: "Supporting Partner",
};

export const audienceLabels: Record<AnnouncementAudience, string> = {
  public: "Public",
  participants: "Participants",
  registered_teams: "Registered teams",
  finalists: "Finalists",
  judges: "Judges",
};

export const statusLabels: Record<PublicationStatus, string> = {
  draft: "Draft",
  approved: "Published",
  archived: "Archived",
};
