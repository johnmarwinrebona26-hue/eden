import React, { useEffect, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { getChaptersByNovel } from '../database/chapterDB';
import { formatDate } from '../core/utils';
import type { Chapter } from '../database/db';

export default function ChapterHistoryScreen() {
  const [, navigate] = useLocation();
  const params = useParams<{ novelId: string }>();
  const novelId = parseInt(params.novelId ?? '0');
  const [chapters, setChapters] = useState<Chapter[]>([]);

  useEffect(() => {
    if (novelId) getChaptersByNovel(novelId).then(setChapters);
  }, [novelId]);

  return (
    <div className="min-h-dvh flex flex-col bg-[#080812]">
      <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-800">
        <button onClick={() => navigate(-1 as any)} className="text-gray-400 hover:text-white"><ArrowLeft size={20} /></button>
        <h1 className="text-white font-bold text-lg">Chapter History</h1>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {chapters.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <BookOpen size={48} className="mx-auto mb-3 opacity-30" />
            <p>No chapters completed yet</p>
          </div>
        ) : (
          [...chapters].reverse().map(ch => (
            <div key={ch.id} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-gray-500 text-xs">Chapter {ch.chapter_number}</p>
                  <h3 className="text-white font-bold mt-0.5">{ch.title}</h3>
                  {ch.summary && <p className="text-gray-400 text-xs mt-2 leading-relaxed">{ch.summary}</p>}
                </div>
                <span className="text-gray-600 text-xs shrink-0">{formatDate(ch.created_at)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
