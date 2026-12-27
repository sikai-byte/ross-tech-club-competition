"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  ["/organizer", "Overview"],
  ["/organizer/roster", "Roster"],
  ["/organizer/teams", "Teams"],
  ["/organizer/registered", "Registered teams"],
  ["/organizer/access", "Access"],
  ["/organizer/audit", "Audit log"],
  ["/organizer/content", "Content"],
] as const;

export function OrganizerNav({
  kickoff = false,
  round1 = false,
  finals = false,
  closeout = false,
}: {
  kickoff?: boolean;
  round1?: boolean;
  finals?: boolean;
  closeout?: boolean;
}) {
  const pathname = usePathname();
  const entries = [
    ...NAV,
    ...(kickoff ? [["/organizer/kickoff", "Kickoff"]] : []),
    ...(round1 ? [["/organizer/round1", "Round 1"]] : []),
    ...(finals ? [["/organizer/finals", "Finals"]] : []),
    ...(closeout ? [["/organizer/closeout", "Closeout"]] : []),
  ];

  return (
    <nav aria-label="Organizer navigation" className="flex gap-4 overflow-x-auto pb-2 text-sm font-medium">
      {entries.map(([href, label]) => {
        const active = pathname === href || (href !== "/organizer" && pathname.startsWith(`${href}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 py-1 hover:text-ross-maize ${
              active ? "border-ross-maize text-ross-maize" : "border-transparent"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
