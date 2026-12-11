import type { ReactNode } from 'react';
import { amountLabel, isUnmade, nutritionStyle, stockNutritions, stockTags } from '../lib/model';
import type { Ingredient, Nutrition, Stock } from '../lib/types';

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <>
      <div className="dim" onClick={onClose} />
      <div className="sheet" role="dialog">
        <div className="grab" />
        {children}
      </div>
    </>
  );
}

/** over: シートの上に重ねて出す（シートも暗くする） */
export function Dialog({ children, onClose, over }: { children: ReactNode; onClose?: () => void; over?: boolean }) {
  return (
    <>
      <div className={`dim${over ? ' over' : ''}`} onClick={onClose} />
      <div className={`dialog${over ? ' over' : ''}`} role="dialog">
        {children}
      </div>
    </>
  );
}

export function Tags({ stock, ings, isNew }: { stock: Stock; ings: Map<string, Ingredient>; isNew?: boolean }) {
  const t = stockTags(stock, ings);
  const showNew = isNew ?? t.isNew;
  return (
    <>
      {isUnmade(stock) && <span className="tag t-draft">仮</span>}
      {t.ng.length > 0 && <span className="tag t-ng">NG</span>}
      {showNew && <span className="tag t-new">NEW</span>}
      {t.dislike.length > 0 && <span className="tag t-dis">苦手</span>}
      {t.iron && <span className="tag t-fe">Fe</span>}
      {t.allergens.filter((a) => a !== '魚').map((a) => (
        <span key={a} className="tag t-alg">{a}</span>
      ))}
    </>
  );
}

export function StockChip({
  stock, ings, qty, onClick, small, isNew, auto, locked, eaten,
}: {
  stock: Stock;
  ings: Map<string, Ingredient>;
  qty?: number;
  onClick?: () => void;
  small?: boolean;
  isNew?: boolean;
  auto?: boolean;
  locked?: boolean;
  eaten?: string;
}) {
  const nuts = stockNutritions(stock, ings);
  const t = stockTags(stock, ings);
  const showNew = isNew ?? t.isNew;
  const style = { ...nutritionStyle(nuts), ...(eaten === 'skipped' ? { opacity: 0.45, textDecoration: 'line-through' } : {}) };
  if (small) {
    return (
      <span className={`mini${showNew ? ' chip new' : ''}`} style={style}>
        {stock.name}
      </span>
    );
  }
  return (
    <button type="button" className={`chip${showNew ? ' new' : ''}`} style={style} onClick={onClick}>
      {eaten === 'eaten' && <span className="tag t-ok">✓</span>}
      {eaten === 'partial' && <span className="tag t-ok">△</span>}
      {stock.name} <Tags stock={stock} ings={ings} isNew={showNew} />
      {auto && <span className="tag t-auto">自動</span>}
      {locked && <span className="tag t-gray">固定</span>}
      {qty !== undefined && <small>{amountLabel(stock, qty)}</small>}
    </button>
  );
}

export function NutritionSwatch({ nuts }: { nuts: Nutrition[] }) {
  return <span className="sw" style={nutritionStyle(nuts)} />;
}

export function IngredientPill({ ing }: { ing: Ingredient }) {
  const style = nutritionStyle(ing.nutrition ? [ing.nutrition] : []);
  return <span style={style}>{ing.name}</span>;
}

export function Radio<T extends string>({
  value, options, onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="radio">
      {options.map((o) => (
        <button type="button" key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
