"use client";
import { Sparkles } from "lucide-react";

// All page-level review entry points open the same unified project chat.
export default function QuickReview({ onOpen }) {
  return (
    <button
      type="button"
      className="wingNextToggle no-print"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label="Open Wing AI project chat"
    >
      <Sparkles size={17} /> AI review
    </button>
  );
}
