import type { TableView } from "@sakutina/activity-protocol";
import { Avatar } from "@/shared/ui/avatar.tsx";

/** Members connected to the table without a seat. */
export function Bench({ members }: { members: TableView["bench"] }) {
  if (members.length === 0) return null;

  return (
    <div style={{ position: "absolute", left: 30, top: 84, zIndex: 20, display: "flex", alignItems: "center", gap: 10 }}>
      <div className="bench">
        {members.slice(0, 3).map((member) => (
          <Avatar key={member.memberId} id={member.memberId} name={member.name} size={38} font={16} />
        ))}
      </div>
      <span className="tag" style={{ gap: 6 }}>
        <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
          <path d="M1 6c2-3.5 4.5-5 7-5s5 1.500 7 5c-2 3.500-4.500 5-7 5S3 9.500 1 6Z" fill="none" stroke="#d6c8ff" strokeWidth="1.8" />
          <circle cx="8" cy="6" r="2.2" fill="#d6c8ff" />
        </svg>
        {members.length} en tribune
      </span>
    </div>
  );
}
