"use client";

import { useEffect, useState } from "react";

function formatIstNow() {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date());
  } catch {
    return "--:--:--";
  }
}

export default function LiveIstClock() {
  const [time, setTime] = useState("--:--:--");

  useEffect(() => {
    setTime(formatIstNow());
    const id = window.setInterval(() => setTime(formatIstNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return <span>SCHEDULES IN IST — {time}</span>;
}
