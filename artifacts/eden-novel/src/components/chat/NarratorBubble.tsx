import React from 'react';

interface Props {
  content: string;
  isTimeSkip?: boolean;
  timeSkipLabel?: string;
  isStreaming?: boolean;
  textSize?: 'small' | 'medium' | 'large';
}

const TEXT_SIZE = { small: 'text-xs', medium: 'text-sm', large: 'text-base' };

export default function NarratorBubble({ content, isTimeSkip, timeSkipLabel, isStreaming, textSize = 'medium' }: Props) {
  if (isTimeSkip) {
    return (
      <div className="flex items-center gap-3 my-4 bubble-animate px-4">
        <div className="flex-1 h-px bg-gray-700" />
        <span className="text-gray-400 text-xs font-semibold">{timeSkipLabel}</span>
        <div className="flex-1 h-px bg-gray-700" />
      </div>
    );
  }

  return (
    <div className="mx-2 mb-3 bubble-animate">
      <div className="bg-gray-800/50 border border-gray-700/30 rounded-xl px-4 py-3">
        <p className={`text-gray-300 ${TEXT_SIZE[textSize]} leading-relaxed italic whitespace-pre-wrap`}>
          {content}
          {isStreaming && <span className="inline-block w-0.5 h-4 bg-gray-400 animate-pulse ml-0.5 -mb-1" />}
        </p>
      </div>
    </div>
  );
}
