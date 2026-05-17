import React, { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { motion } from 'framer-motion';
import { Plus, BookOpen, Trash2, Clock, Settings, Layers, ChevronRight, Sparkles } from 'lucide-react';
import { listNovels, removeNovel } from '../services/novelService';
import { formatDate } from '../core/utils';
import { GENRES } from '../core/constants';
import { getChaptersByNovel } from '../database/chapterDB';
import type { Novel } from '../database/db';

export default function NovelSelectionScreen() {
  const [, navigate] = useLocation();
  const [novels, setNovels] = useState<Novel[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [chapterCounts, setChapterCounts] = useState<Record<number, number>>({});

  const load = async () => {
    setLoading(true);
    const data = await listNovels();
    setNovels(data);
    const counts: Record<number, number> = {};
    await Promise.all(data.map(async n => {
      if (n.id) {
        const chapters = await getChaptersByNovel(n.id);
        counts[n.id] = chapters.length;
      }
    }));
    setChapterCounts(counts);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id: number) => {
    if (deleteConfirm === id) {
      await removeNovel(id);
      setDeleteConfirm(null);
      load();
    } else {
      setDeleteConfirm(id);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  const getGenreInfo = (genreId: string) => GENRES.find(g => g.id === genreId);

  return (
    <div className="min-h-dvh flex flex-col bg-[#060610] safe-top">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800/50">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-700 flex items-center justify-center shadow-lg shadow-indigo-900/40">
            <BookOpen size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-white font-bold text-base leading-tight">Eden Novel</h1>
            <p className="text-gray-600 text-xs">AI Narrative Engine</p>
          </div>
        </div>
        <button
          onClick={() => navigate('/settings')}
          className="w-9 h-9 rounded-xl bg-gray-900/60 border border-gray-800 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
        >
          <Settings size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-5 no-scrollbar">
        {/* New Novel Button */}
        <motion.button
          whileTap={{ scale: 0.98 }}
          onClick={() => navigate('/genre-picker')}
          className="w-full border-2 border-dashed border-indigo-700/40 hover:border-indigo-600/70 rounded-2xl py-5 flex flex-col items-center gap-2 text-indigo-400 hover:text-indigo-300 transition-all mb-5 group"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-900/40 border border-indigo-700/40 flex items-center justify-center group-hover:bg-indigo-900/60 transition-colors">
            <Plus size={20} />
          </div>
          <span className="font-semibold text-sm">New Novel</span>
          <span className="text-xs text-indigo-600 group-hover:text-indigo-500 transition-colors">20 genres · AI-powered narrative</span>
        </motion.button>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-600 text-xs">Loading your stories…</p>
          </div>
        ) : novels.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-16 text-gray-600"
          >
            <div className="w-20 h-20 rounded-2xl bg-gray-900/60 border border-gray-800 flex items-center justify-center mx-auto mb-4">
              <Sparkles size={32} className="opacity-30" />
            </div>
            <p className="font-semibold text-gray-500 mb-1">No stories yet</p>
            <p className="text-xs">Create your first novel to begin</p>
          </motion.div>
        ) : (
          <div className="space-y-3">
            <p className="text-gray-600 text-xs px-1 mb-3">{novels.length} {novels.length === 1 ? 'story' : 'stories'}</p>
            {novels.map((novel, idx) => {
              const genre = getGenreInfo(novel.genre);
              const chCount = novel.id ? (chapterCounts[novel.id] ?? 0) : 0;
              return (
                <motion.div
                  key={novel.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="rounded-2xl border border-gray-800/60 overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${genre?.color ?? '#1a1a2a'}66, #0a0a14)` }}
                >
                  <button
                    onClick={() => navigate(`/story/${novel.id}`)}
                    className="w-full text-left p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-2xl">{genre?.icon}</span>
                          <div className="flex-1 min-w-0">
                            <h3 className="text-white font-bold text-base leading-tight truncate">{novel.title}</h3>
                            <p className="text-gray-500 text-xs capitalize">{novel.mc_name} · {genre?.name}</p>
                          </div>
                        </div>

                        {/* Stats Row */}
                        <div className="flex items-center gap-3 mt-2">
                          <div className="flex items-center gap-1 text-gray-500 text-xs">
                            <Layers size={10} />
                            <span>{chCount > 0 ? `${chCount} chapters` : `Ch. ${novel.total_chapters || 1}`}</span>
                          </div>
                          <div className="flex items-center gap-1 text-gray-600 text-xs">
                            <Clock size={10} />
                            <span>{formatDate(novel.last_played_at)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        <div className="flex items-center gap-1 px-2.5 py-1.5 bg-indigo-700/30 border border-indigo-700/30 rounded-xl text-indigo-300 text-xs font-semibold">
                          Continue <ChevronRight size={12} />
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Chapter History button */}
                  {chCount > 0 && (
                    <div className="px-4 pb-3 flex items-center justify-between">
                      <button
                        onClick={() => navigate(`/chapter-history/${novel.id}`)}
                        className="flex items-center gap-1 text-xs text-gray-600 hover:text-gray-400 transition-colors"
                      >
                        <Layers size={10} />
                        View {chCount} chapter{chCount !== 1 ? 's' : ''}
                      </button>
                      <button
                        onClick={() => handleDelete(novel.id!)}
                        className={`text-xs flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${deleteConfirm === novel.id ? 'bg-red-900/50 text-red-400 border border-red-800/50' : 'text-gray-700 hover:text-gray-500'}`}
                      >
                        <Trash2 size={11} />
                        {deleteConfirm === novel.id ? 'Confirm?' : 'Delete'}
                      </button>
                    </div>
                  )}
                  {chCount === 0 && (
                    <div className="px-4 pb-3 flex justify-end">
                      <button
                        onClick={() => handleDelete(novel.id!)}
                        className={`text-xs flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${deleteConfirm === novel.id ? 'bg-red-900/50 text-red-400 border border-red-800/50' : 'text-gray-700 hover:text-gray-500'}`}
                      >
                        <Trash2 size={11} />
                        {deleteConfirm === novel.id ? 'Confirm?' : 'Delete'}
                      </button>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
