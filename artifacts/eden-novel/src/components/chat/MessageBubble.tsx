import React from 'react';
import CharacterAvatar from './CharacterAvatar';

interface Props {
  speaker?: string;
  content: string;
  bubbleColor?: string;
  isUser?: boolean;
  isStreaming?: boolean;
  textSize?: 'small' | 'medium' | 'large';
}

const TEXT_SIZE = { small: 'text-xs', medium: 'text-sm', large: 'text-base' };

export default function MessageBubble({ speaker, content, bubbleColor = '#1e3a5f', isUser = false, isStreaming = false, textSize = 'medium' }: Props) {
  if (isUser) {
    return (
      <div className="flex justify-end mb-3 bubble-animate">
        <div className="max-w-[78%]">
          <div className="bg-blue-900/70 border border-blue-700/40 rounded-2xl rounded-br-sm px-4 py-3">
            <p className={`text-blue-100 ${TEXT_SIZE[textSize]} leading-relaxed`}>{content}</p>
            {isStreaming && <span className="inline-block w-1 h-4 bg-blue-400 animate-pulse ml-1 -mb-1" />}
          </div>
          <p className="text-xs text-gray-600 text-right mt-0.5 px-1">{speaker ?? 'You'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-end gap-2 mb-3 bubble-animate">
      <CharacterAvatar name={speaker ?? '?'} color={bubbleColor} />
      <div className="max-w-[78%]">
        {speaker && (
          <p className="text-xs font-semibold mb-1 px-1" style={{ color: bubbleColor }}>
            {speaker}
          </p>
        )}
        <div
          className="rounded-2xl rounded-bl-sm px-4 py-3"
          style={{ backgroundColor: `${bubbleColor}33`, borderLeft: `2px solid ${bubbleColor}88` }}
        >
          <p className={`text-gray-100 ${TEXT_SIZE[textSize]} leading-relaxed whitespace-pre-wrap`}>
            {content}
            {isStreaming && <span className="inline-block w-0.5 h-4 bg-gray-300 animate-pulse ml-0.5 -mb-1" />}
          </p>
        </div>
      </div>
    </div>
  );
}
