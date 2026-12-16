'use client';

import React from 'react';
import MysticMarkdown from '../../MysticMarkdown';
import { HexagramDisplay } from '../IChing/HexagramDisplay';
import { BaziChart } from '../Bazi/BaziChart';
import { JourneyEntry, TarotDetails, BaziDetails, IChingDetails } from '@/app/types/divination';
import { renderQimenChart } from '@/lib/qimen/render';

interface EntryDetailRendererProps {
  entry: JourneyEntry;
}

export default function EntryDetailRenderer({ entry }: EntryDetailRendererProps) {
  const details = entry.details;
  if (!details) return <MysticMarkdown content={entry.summary} />;

  // Extract pure initial reading from the first model message or fallback to details.text
  const modelMsg = details.messages && Array.isArray(details.messages) ? details.messages.find((m: any) => m.role === 'model') : null;
  let initialText = modelMsg?.content || details.text || entry.summary || "";

  // Only strip legacy appended follow-up questions from ancient versions, NEVER strip valid markdown dividers (---)
  if (initialText.includes('\n\n---\n\n**问**：')) {
    initialText = initialText.split('\n\n---\n\n**问**：')[0].trim();
  } else if (initialText.includes('**问**：\n')) {
    initialText = initialText.split('**问**：\n')[0].trim();
  }

  switch (details.type) {
    case 'tarot': {
      const tarot = details as TarotDetails;
      return (
        <div className="space-y-8">
          <MysticMarkdown content={initialText} cards={tarot.cards} />
        </div>
      );
    }
    case 'iching': {
      const iching = details as IChingDetails;
      return (
        <div className="space-y-8">
          {iching.data?.hexagrams && iching.data.hexagrams.length === 6 && (
            <HexagramDisplay lines={iching.data.hexagrams} />
          )}
          {iching.data?.qimen && (
            <pre className="whitespace-pre-wrap rounded-xl bg-black/5 p-4 text-sm leading-relaxed dark:bg-white/5">
              {renderQimenChart(iching.data.qimen)}
            </pre>
          )}
          <MysticMarkdown content={initialText} />
        </div>
      );
    }
    case 'bazi': {
      return (
        <div className="space-y-8">
          <MysticMarkdown content={initialText} />
        </div>
      );
    }
    default:
      return <MysticMarkdown content={initialText} />;
  }
}
