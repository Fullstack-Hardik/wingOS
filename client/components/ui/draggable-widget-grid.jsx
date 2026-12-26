"use client";

/**
 * Draggable Widget Grid (JS/JSX adaptation for WingOS)
 * Adapted from @carolinaraulino's 21st.dev Draggable Widget Grid.
 *
 * Uses WingOS's native CSS variables (no Tailwind/TypeScript required)
 * and existing `motion/react` dependency for spring-animated exact tiling.
 *
 * - Mouse / pen drag immediately.
 * - Touch uses a 350ms long-press so mobile scrolling stays natural.
 * - Keyboard: focus a widget, hold Alt and press Arrow keys to reorder.
 * - Persists order in localStorage when `storageKey` is provided.
 */

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MotionConfig, motion, useDragControls } from "motion/react";

const SPANS = {
  sm: { col: 1, row: 1 },
  wide: { col: 2, row: 1 },
  tall: { col: 1, row: 2 },
  lg: { col: 2, row: 2 },
};

const SIZE_LABELS = {
  sm: "Small",
  wide: "Wide",
  tall: "Tall",
  lg: "Large",
};

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function sizeOf(w, h) {
  if (w >= 2 && h >= 2) return "lg";
  if (w >= 2) return "wide";
  if (h >= 2) return "tall";
  return "sm";
}

const overlaps = (a, b) =>
  a.col < b.col + b.w &&
  b.col < a.col + a.w &&
  a.row < b.row + b.h &&
  b.row < a.row + a.h;

const contains = (outer, inner) =>
  inner.col >= outer.col &&
  inner.row >= outer.row &&
  inner.col + inner.w <= outer.col + outer.w &&
  inner.row + inner.h <= outer.row + outer.h;

function spanOf(item, columns) {
  const s = SPANS[item.size] || SPANS.sm;
  return { w: Math.min(s.col, columns), h: s.row };
}

function layout(items, columns) {
  if (columns < 1 || !items.length) return [];
  return tile(items, columns) ?? pack(items, columns);
}

const TILING_BUDGET = 20000;

function tile(items, columns) {
  const spans = items.map((item) => spanOf(item, columns));
  const area = spans.reduce((n, s) => n + s.w * s.h, 0);
  const rows = Math.ceil(area / columns);
  const grid = new Array(rows * columns).fill(false);
  const used = new Array(items.length).fill(false);
  const out = [];
  let budget = TILING_BUDGET;

  const fits = (w, h, r, c) => {
    if (c + w > columns || r + h > rows) return false;
    for (let y = r; y < r + h; y++) {
      for (let x = c; x < c + w; x++) {
        if (grid[y * columns + x]) return false;
      }
    }
    return true;
  };
  const mark = (w, h, r, c, v) => {
    for (let y = r; y < r + h; y++) {
      for (let x = c; x < c + w; x++) {
        grid[y * columns + x] = v;
      }
    }
  };

  const place = (count) => {
    if (count === items.length) return true;
    if (--budget < 0) return false;
    const i = grid.indexOf(false);
    if (i < 0) return false;
    const r = Math.floor(i / columns);
    const c = i % columns;
    const tried = new Set();
    for (let k = 0; k < items.length; k++) {
      if (used[k]) continue;
      const { w, h } = spans[k];
      const shape = `${w}x${h}`;
      if (tried.has(shape) || !fits(w, h, r, c)) continue;
      tried.add(shape);
      used[k] = true;
      mark(w, h, r, c, true);
      out.push({ id: items[k].id, col: c, row: r, w, h });
      if (place(count + 1)) return true;
      out.pop();
      mark(w, h, r, c, false);
      used[k] = false;
    }
    return false;
  };

  return place(0) ? out : null;
}

function pack(items, columns) {
  const out = [];
  let row = 0;
  let queue = items.map((item) => ({ id: item.id, ...spanOf(item, columns) }));

  while (queue.length > 0) {
    const height = Math.max(...queue.slice(0, columns).map((q) => q.h));
    const cells = new Array(height * columns).fill(false);
    const band = [];
    const rest = [];

    for (const q of queue) {
      let spot = -1;
      for (let i = 0; i < cells.length && spot < 0; i++) {
        const r = Math.floor(i / columns);
        const c = i % columns;
        if (c + q.w > columns || r + q.h > height) continue;
        let free = true;
        for (let y = r; y < r + q.h && free; y++) {
          for (let x = c; x < c + q.w && free; x++) {
            if (cells[y * columns + x]) free = false;
          }
        }
        if (free) spot = i;
      }
      if (spot < 0 || rest.length > 0) {
        rest.push(q);
        continue;
      }
      const r = Math.floor(spot / columns);
      const c = spot % columns;
      for (let y = r; y < r + q.h; y++) {
        for (let x = c; x < c + q.w; x++) cells[y * columns + x] = true;
      }
      band.push({ id: q.id, col: c, row: r, w: q.w, h: q.h });
    }

    for (let i = 0; i < cells.length; i++) {
      if (cells[i]) continue;
      const r = Math.floor(i / columns);
      const c = i % columns;
      const left = band.find(
        (p) => p.col + p.w === c && p.row <= r && p.row + p.h > r && p.h === 1,
      );
      const above = band.find(
        (p) => p.row + p.h === r && p.col === c && p.w === 1,
      );
      const grow = left ?? above;
      if (!grow) continue;
      if (grow === left) grow.w += 1;
      else grow.h += 1;
      cells[i] = true;
    }

    for (const p of band) out.push({ ...p, row: p.row + row });
    row += height;
    queue = rest;
  }

  return out;
}

const MAX_SWAP_GROW = 2;

function groupSwap(placed, sourceId, targetId, columns) {
  const source = placed.find((p) => p.id === sourceId);
  const target = placed.find((p) => p.id === targetId);
  if (!source || !target) return null;
  if (source.w === target.w && source.h === target.h) return null;

  const [small, big] =
    source.w * source.h <= target.w * target.h
      ? [source, target]
      : [target, source];
  const byId = new Map(placed.map((p) => [p.id, p]));

  const rowMin = Math.max(0, small.row - MAX_SWAP_GROW + 1);
  const rowMax = small.row;
  const colMin = Math.max(0, small.col - MAX_SWAP_GROW + 1);
  const colMax = Math.min(small.col, columns - big.w);

  for (let r = small.row; r >= rowMin; r--) {
    if (r > rowMax) continue;
    for (let c = small.col; c >= colMin; c--) {
      if (c > colMax) continue;
      const box = { col: c, row: r, w: big.w, h: big.h };
      if (!contains(box, small)) continue;
      const inside = placed.filter((p) => overlaps(p, box));
      if (inside.includes(big)) continue;
      if (!inside.every((p) => contains(box, p))) continue;
      if (inside.length < 2) continue;

      const area = inside.reduce((n, p) => n + p.w * p.h, 0);
      if (area !== box.w * box.h) continue;

      const mates = inside
        .filter((p) => p.id !== small.id)
        .map((p) => ({ ...p, col: p.col - box.col, row: p.row - box.row }));

      const next = new Map(byId);
      const smallRel = {
        col: small.col - box.col,
        row: small.row - box.row,
        w: small.w,
        h: small.h,
      };
      next.set(big.id, { ...big, col: box.col, row: box.row });
      next.set(small.id, {
        ...small,
        col: big.col + smallRel.col,
        row: big.row + smallRel.row,
      });
      for (const m of mates) {
        next.set(m.id, {
          ...m,
          col: big.col + m.col,
          row: big.row + m.row,
        });
      }
      return [...next.values()];
    }
  }
  return null;
}

function orderByReading(placed) {
  return [...placed]
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((p) => p.id);
}

function reorder(items, ids) {
  const byId = new Map(items.map((it) => [it.id, it]));
  const out = [];
  for (const id of ids) {
    const it = byId.get(id);
    if (it) {
      out.push(it);
      byId.delete(id);
    }
  }
  for (const it of byId.values()) out.push(it);
  return out;
}

function mergeStoredOrder(items, storedIds) {
  if (!Array.isArray(storedIds) || !storedIds.length) return items;
  return reorder(items, storedIds);
}

function readStoredOrder(storageKey) {
  if (typeof window === "undefined" || !storageKey) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const ARROW_DELTA = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function findNeighbor(placed, id, key) {
  const [dx, dy] = ARROW_DELTA[key];
  const cur = placed.find((p) => p.id === id);
  if (!cur) return null;
  const cx = cur.col + cur.w / 2;
  const cy = cur.row + cur.h / 2;

  let best = null;
  let bestDist = Infinity;

  for (const p of placed) {
    if (p.id === id) continue;
    const px = p.col + p.w / 2;
    const py = p.row + p.h / 2;
    const main = dx !== 0 ? (px - cx) * dx : (py - cy) * dy;
    if (main <= 0.1) continue;
    const cross = dx !== 0 ? Math.abs(py - cy) : Math.abs(px - cx);
    const dist = main * 1 + cross * 2.2;
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best?.id ?? null;
}

const SPRING = { type: "spring", stiffness: 360, damping: 32, mass: 0.9 };
const LONG_PRESS_MS = 350;

const WidgetTile = memo(function WidgetTile({
  item,
  rect,
  size,
  editable,
  isDragging,
  isLanded,
  posInSet,
  setSize,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
  onKeyMove,
  renderItem,
  hintId,
}) {
  const controls = useDragControls();
  const pressTimer = useRef(null);
  const startPos = useRef(null);

  const clearTimer = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handlePointerDown = (e) => {
    if (!editable) return;
    if (e.button !== undefined && e.button !== 0) return;
    const target = e.target;
    if (target?.closest?.("a, button, input, select, textarea, [data-no-drag]")) {
      return;
    }
    if (e.pointerType === "touch") {
      startPos.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      pressTimer.current = setTimeout(() => {
        controls.start(e);
      }, LONG_PRESS_MS);
    } else {
      controls.start(e);
    }
  };

  const handlePointerMove = (e) => {
    if (!pressTimer.current || !startPos.current) return;
    const dist = Math.hypot(
      e.clientX - startPos.current.x,
      e.clientY - startPos.current.y,
    );
    if (dist > 8) clearTimer();
  };

  const handleKeyDown = (e) => {
    if (!editable || !e.altKey || !ARROW_DELTA[e.key]) return;
    e.preventDefault();
    onKeyMove(item.id, e.key);
  };

  return (
    <motion.div
      role="listitem"
      aria-posinset={posInSet}
      aria-setsize={setSize}
      aria-label={item.label || `${SIZE_LABELS[size] || "Widget"} card`}
      aria-describedby={editable ? hintId : undefined}
      tabIndex={editable ? 0 : undefined}
      className={"dwgWidget " + (isDragging ? "is-dragging" : "")}
      initial={false}
      animate={{
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        scale: isDragging ? 1.025 : 1,
      }}
      transition={isDragging ? { duration: 0 } : SPRING}
      style={{ zIndex: isDragging ? 30 : 1 }}
      drag={editable}
      dragControls={controls}
      dragListener={false}
      dragMomentum={false}
      dragElastic={0.08}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onDragStart={() => onStartDrag(item.id)}
      onDrag={(_, info) => onMoveDrag(item.id, info.point)}
      onDragEnd={() => onEndDrag(item.id)}
      onKeyDown={handleKeyDown}
    >
      <div className={"dwgCard " + (isLanded ? "dwgLanded" : "")}>
        {renderItem ? renderItem(item, size) : item.label || item.id}
      </div>
    </motion.div>
  );
});

export function DraggableWidgetGrid({
  items = [],
  onChange,
  renderItem,
  editable = true,
  maxColumns = 3,
  cellSize = 270,
  gap = 14,
  radius = 16,
  storageKey = "",
  resetSignal = 0,
  className = "",
}) {
  const hintId = useId();
  const rootRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [order, setOrder] = useState(() =>
    mergeStoredOrder(items, readStoredOrder(storageKey)),
  );
  const [draggingId, setDraggingId] = useState(null);
  const [landedId, setLandedId] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const lastReset = useRef(resetSignal);

  // Sync incoming item additions/removals/size changes without losing user order.
  useEffect(() => {
    setOrder((prev) => {
      if (resetSignal !== lastReset.current) {
        lastReset.current = resetSignal;
        if (storageKey && typeof window !== "undefined") {
          try {
            window.localStorage.removeItem(storageKey);
          } catch {}
        }
        return items;
      }
      const nextById = new Map(items.map((it) => [it.id, it]));
      const merged = [];
      for (const old of prev) {
        const fresh = nextById.get(old.id);
        if (fresh) {
          merged.push(fresh);
          nextById.delete(old.id);
        }
      }
      for (const fresh of nextById.values()) merged.push(fresh);
      return merged;
    });
  }, [items, resetSignal, storageKey]);

  useIsoLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const columns = useMemo(() => {
    if (!width) return Math.min(maxColumns, 3);
    const fit = Math.floor((width + gap) / (cellSize + gap));
    return Math.max(1, Math.min(maxColumns, fit));
  }, [width, cellSize, gap, maxColumns]);

  const placed = useMemo(() => layout(order, columns), [order, columns]);

  const cellWidth = useMemo(() => {
    if (!width || columns < 1) return cellSize;
    return (width - gap * (columns - 1)) / columns;
  }, [width, columns, gap, cellSize]);

  const cellHeight = useMemo(() => {
    if (columns === 1) return 210;
    return Math.max(176, Math.min(228, Math.round(cellWidth * 0.62)));
  }, [columns, cellWidth]);

  const totalRows = useMemo(
    () => placed.reduce((m, p) => Math.max(m, p.row + p.h), 0),
    [placed],
  );

  const gridHeight =
    totalRows > 0 ? totalRows * cellHeight + (totalRows - 1) * gap : 0;

  const rects = useMemo(() => {
    const map = new Map();
    for (const p of placed) {
      map.set(p.id, {
        x: p.col * (cellWidth + gap),
        y: p.row * (cellHeight + gap),
        width: p.w * cellWidth + (p.w - 1) * gap,
        height: p.h * cellHeight + (p.h - 1) * gap,
        size: sizeOf(p.w, p.h),
      });
    }
    return map;
  }, [placed, cellWidth, cellHeight, gap]);

  const persistOrder = useCallback(
    (next) => {
      if (storageKey && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            storageKey,
            JSON.stringify(next.map((it) => it.id)),
          );
        } catch {}
      }
      onChange?.(next);
    },
    [storageKey, onChange],
  );

  const swapWithTarget = useCallback(
    (sourceId, targetId) => {
      if (!targetId || sourceId === targetId) return;
      setOrder((prev) => {
        const curPlaced = layout(prev, columns);
        const grouped = groupSwap(curPlaced, sourceId, targetId, columns);
        let nextIds;
        if (grouped) {
          nextIds = orderByReading(grouped);
        } else {
          const ids = orderByReading(curPlaced);
          const si = ids.indexOf(sourceId);
          const ti = ids.indexOf(targetId);
          if (si < 0 || ti < 0) return prev;
          const copy = [...ids];
          copy.splice(si, 1);
          copy.splice(ti, 0, sourceId);
          nextIds = copy;
        }
        const next = reorder(prev, nextIds);
        persistOrder(next);
        return next;
      });
    },
    [columns, persistOrder],
  );

  const lastSwapAt = useRef(0);
  const handleStartDrag = useCallback((id) => {
    setDraggingId(id);
  }, []);

  const handleMoveDrag = useCallback(
    (id, point) => {
      const now = Date.now();
      if (now - lastSwapAt.current < 140) return;
      const el = rootRef.current;
      if (!el) return;
      const bounds = el.getBoundingClientRect();
      const lx = point.x - bounds.left;
      const ly = point.y - bounds.top;

      for (const p of placed) {
        if (p.id === id) continue;
        const r = rects.get(p.id);
        if (!r) continue;
        if (lx >= r.x && lx <= r.x + r.width && ly >= r.y && ly <= r.y + r.height) {
          lastSwapAt.current = now;
          swapWithTarget(id, p.id);
          break;
        }
      }
    },
    [placed, rects, swapWithTarget],
  );

  const handleEndDrag = useCallback((id) => {
    setDraggingId(null);
    setLandedId(id);
    setTimeout(() => {
      setLandedId((cur) => (cur === id ? null : cur));
    }, 360);
  }, []);

  const handleKeyMove = useCallback(
    (id, key) => {
      const targetId = findNeighbor(placed, id, key);
      if (!targetId) return;
      swapWithTarget(id, targetId);
      setLandedId(id);
      setAnnouncement(`Moved widget toward ${key.replace("Arrow", "").toLowerCase()}.`);
      setTimeout(() => {
        setLandedId((cur) => (cur === id ? null : cur));
      }, 360);
    },
    [placed, swapWithTarget],
  );

  const readingIndex = useMemo(() => {
    const ids = orderByReading(placed);
    const map = new Map();
    ids.forEach((id, i) => map.set(id, i + 1));
    return map;
  }, [placed]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={"dwgRoot " + className}
        style={{ "--dwg-radius": `${radius}px` }}
      >
        <span id={hintId} className="srOnly">
          Drag to rearrange widgets, or hold Alt and press Arrow keys.
        </span>
        <span aria-live="polite" className="srOnly">
          {announcement}
        </span>
        <div
          ref={rootRef}
          role="list"
          className="dwgGrid"
          style={{ height: gridHeight || undefined }}
        >
          {width > 0 &&
            order.map((item) => {
              const rect = rects.get(item.id);
              if (!rect) return null;
              return (
                <WidgetTile
                  key={item.id}
                  item={item}
                  rect={rect}
                  size={rect.size}
                  editable={editable && columns > 1}
                  isDragging={draggingId === item.id}
                  isLanded={landedId === item.id}
                  posInSet={readingIndex.get(item.id) || 1}
                  setSize={order.length}
                  onStartDrag={handleStartDrag}
                  onMoveDrag={handleMoveDrag}
                  onEndDrag={handleEndDrag}
                  onKeyMove={handleKeyMove}
                  renderItem={renderItem}
                  hintId={hintId}
                />
              );
            })}
        </div>
      </div>
    </MotionConfig>
  );
}
