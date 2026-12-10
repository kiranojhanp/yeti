"use client";

import type { ReactNode } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export type FaqEntry = {
  question: string;
  answer: ReactNode;
};

export function FaqAccordion({ items }: { items: FaqEntry[] }) {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue="faq-1"
      className="faq-acc"
    >
      {items.map((item, index) => (
        <AccordionItem
          key={item.question}
          value={`faq-${index + 1}`}
          className="faq-acc__item"
        >
          <AccordionTrigger className="faq-acc__trigger">
            <span className="faq-acc__head">
              <span className="faq-acc__num" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="faq-acc__q">{item.question}</span>
            </span>
            <span className="faq-acc__plus" aria-hidden="true" />
          </AccordionTrigger>
          <AccordionContent className="faq-acc__panel">
            {item.answer}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
