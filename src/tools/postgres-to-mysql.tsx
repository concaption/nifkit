"use client";
import { useCallback, useState } from "react";
import { Check, type ToolProps } from "./kit";
import { postgresToMysql } from "./_database/convert";
import { ConverterUI } from "./_database/ConverterUI";

const SAMPLE = `CREATE TYPE order_status AS ENUM ('new', 'paid', 'shipped');

CREATE TABLE public.orders (
    id bigserial PRIMARY KEY,
    public_id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id integer NOT NULL REFERENCES customers(id),
    status order_status DEFAULT 'new' NOT NULL,
    is_gift boolean DEFAULT false NOT NULL,
    tags text[],
    meta jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX CONCURRENTLY idx_orders_customer ON public.orders USING btree (customer_id);

SELECT c.name || ' <' || c.email || '>' AS contact,
       STRING_AGG(o.id::text, ', ' ORDER BY o.id) AS order_ids,
       date_trunc('month', o.created_at) AS month
FROM orders o JOIN customers c ON c.id = o.customer_id
WHERE c.name ILIKE 'a%'
GROUP BY 1, 3
LIMIT 10 OFFSET 20;

INSERT INTO customers (id, name) VALUES (1, 'Ada')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
RETURNING id;`;

export default function PostgresToMysql({ t, c }: ToolProps) {
  const [stripSchema, setStripSchema] = useState(true);
  const convert = useCallback((s: string) => postgresToMysql(s, { stripSchema, boolAsTinyint: true }), [stripSchema]);
  return <ConverterUI t={t} c={c} sample={SAMPLE} convert={convert} outName="mysql.sql" controls={<Check label={t.stripSchema} v={stripSchema} set={setStripSchema} />} />;
}
