"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDownIcon } from "@/components/common/Icons";
import { BR_EASE } from "@/components/motion/MotionPrimitives";

export default function FaqAccordion({ items }) {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <div className="br-faq-list" role="region" aria-label="Frequently asked questions">
      {items.map((item, idx) => {
        const isOpen = openIdx === idx;
        const panelId = `br-faq-panel-${idx}`;
        const btnId = `br-faq-btn-${idx}`;
        return (
          <div key={item.q} className={`br-faq-item ${isOpen ? "is-open" : ""}`}>
            <h3 className="br-faq-item__heading">
              <button
                id={btnId}
                type="button"
                className="br-faq-item__trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIdx(isOpen ? -1 : idx)}
              >
                <span className="br-faq-item__q">{item.q}</span>
                <ChevronDownIcon
                  size={18}
                  className={`br-faq-item__chevron ${isOpen ? "is-open" : ""}`}
                />
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={panelId}
                  role="region"
                  aria-labelledby={btnId}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.28, ease: BR_EASE }}
                  className="br-faq-item__collapse"
                >
                  <p className="br-faq-item__a">{item.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
