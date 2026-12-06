import type { ReactNode } from 'react';
import { amountLabel, nutritionStyle, stockNutritions, stockTags } from '../lib/model';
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

export function Dialog({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <>
      <div className="dim" onClick={onClose} />
      <div className="dialog" role="dialog">
        {children}
      </div>
    </>
  );
}

export function Tags({ stock, ings }: { stock: Stock; ings: Map<string, Ingredient> }) {
  const t = stockTags(stock, ings);
  return (
    <>
      {t.ng.length > 0 && <span className="tag t-ng">NG</span>}
      {t.isNew && <span className="tag t-new">NEW</span>}
      {t.dislike.length > 0 && <span className="tag t-dis">苦手</span>}
      {t.iron && <span className="tag t-fe">Fe</span>}
      {t.allergens.filter((a) => a !== '魚').map((a) => (
        <span key={a} className="tag t-alg">{a}</span>
      ))}
    </>
  );
}

export function StockChip({
  stock, ings, qty, onClick, small,
}: {
  stock: Stock;
  ings: Map<string, Ingredient>;
  qty?: number;
  onClick?: () => void;
  small?: boolean;
}) {
  const nuts = stockNutritions(stock, ings);
  const t = stockTags(stock, ings);
  const style = nutritionStyle(nuts);
  if (small) {
    return (
      <span className={`mini${t.isNew ? ' chip new' : ''}`} style={style}>
        {stock.name}
      </span>
    );
  }
  return (
    <button type="button" className={`chip${t.isNew ? ' new' : ''}`} style={style} onClick={onClick}>
      {stock.name} <Tags stock={stock} ings={ings} />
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
