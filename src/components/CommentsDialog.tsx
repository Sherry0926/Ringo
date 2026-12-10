import { Loader2, MessageSquare, ThumbsUp, X } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "../lib/api";
import type { CommentItem } from "../types";

export interface CommentTarget {
  title: string;
  subtitle?: string;
  thread: string;
}

function formatDate(time: number): string {
  if (!time) return "";
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function CommentRow({
  comment,
  onOpenUser,
}: {
  comment: CommentItem;
  onOpenUser?: (uid: number) => void;
}) {
  return (
    <div className="flex gap-3 py-3">
      <button
        onClick={() => {
          if (comment.user_id > 0) onOpenUser?.(comment.user_id);
        }}
        disabled={comment.user_id === 0}
        title={comment.user_id > 0 ? "查看個人檔案" : ""}
        className={`h-8 w-8 shrink-0 overflow-hidden rounded-full bg-zinc-800 ${
          comment.user_id > 0 ? "cursor-pointer hover:opacity-80" : ""
        }`}
      >
        {comment.avatar ? (
          <img src={comment.avatar} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[11px] text-zinc-500">
            {comment.nickname.slice(0, 1)}
          </span>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-zinc-400">{comment.nickname}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-200">
          {comment.content}
        </p>
        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-zinc-600">
          <span>{formatDate(comment.time)}</span>
          <span className="flex items-center gap-1">
            <ThumbsUp className="h-3 w-3" />
            {comment.liked}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function CommentsDialog({
  target,
  onClose,
  onOpenUser,
}: {
  target: CommentTarget;
  onClose: () => void;
  onOpenUser?: (uid: number) => void;
}) {
  const [hot, setHot] = useState<CommentItem[]>([]);
  const [latest, setLatest] = useState<CommentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const remoteId = target.thread;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    if (!remoteId) {
      setLoading(false);
      setError("目前無法載入評論");
      return;
    }
    void api
      .resourceComments(remoteId, 30, 0)
      .then((payload) => {
        if (cancelled) return;
        setHot(payload.hot);
        setLatest(payload.latest);
        setTotal(payload.total);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [remoteId]);

  const loadMore = async () => {
    if (!remoteId) return;
    setLoadingMore(true);
    try {
      const payload = await api.resourceComments(remoteId, 30, latest.length);
      const known = new Set(latest.map((comment) => comment.id));
      setLatest((current) => [
        ...current,
        ...payload.latest.filter((comment) => !known.has(comment.id)),
      ]);
      setTotal(payload.total);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[78vh] w-[520px] flex-col overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <MessageSquare className="h-4 w-4" />
              評論
              <span className="text-xs font-normal text-zinc-500">
                {total > 0 ? `${total} 條` : ""}
              </span>
            </h3>
            <p className="mt-0.5 truncate text-xs text-zinc-500">
              {target.title}
              {target.subtitle ? ` · ${target.subtitle}` : ""}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          {loading && (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-brand" />
            </div>
          )}

          {!loading && error && (
            <p className="py-16 text-center text-xs text-amber-400">{error}</p>
          )}

          {!loading && !error && hot.length === 0 && latest.length === 0 && (
            <p className="py-16 text-center text-xs text-zinc-600">
              還沒有評論
            </p>
          )}

          {hot.length > 0 && (
            <section>
              <p className="mt-4 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                熱門評論
              </p>
              <div className="divide-y divide-white/5">
                {hot.map((comment) => (
                  <CommentRow
                    key={`hot-${comment.id}`}
                    comment={comment}
                    onOpenUser={onOpenUser}
                  />
                ))}
              </div>
            </section>
          )}

          {latest.length > 0 && (
            <section>
              <p className="mt-4 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                最新評論
              </p>
              <div className="divide-y divide-white/5">
                {latest.map((comment) => (
                  <CommentRow
                    key={comment.id}
                    comment={comment}
                    onOpenUser={onOpenUser}
                  />
                ))}
              </div>
            </section>
          )}

          {latest.length > 0 && latest.length < total && (
            <button
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="my-4 flex w-full items-center justify-center gap-2 rounded-lg bg-white/5 py-2 text-xs text-zinc-400 hover:bg-white/10 disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              載入更多評論
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
