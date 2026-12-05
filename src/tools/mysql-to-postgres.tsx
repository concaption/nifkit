"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { mysqlToPostgres } from "./_database/convert";
import { ConverterUI } from "./_database/ConverterUI";

const SAMPLE = `CREATE TABLE \`orders\` (
  \`id\` int(11) unsigned NOT NULL AUTO_INCREMENT,
  \`customer_id\` int(11) NOT NULL,
  \`status\` enum('new','paid','shipped') NOT NULL DEFAULT 'new',
  \`is_gift\` tinyint(1) NOT NULL DEFAULT '0',
  \`notes\` text COLLATE utf8mb4_unicode_ci COMMENT 'Free text from checkout',
  \`meta\` json DEFAULT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` timestamp NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_customer\` (\`customer_id\`),
  CONSTRAINT \`fk_orders_customer\` FOREIGN KEY (\`customer_id\`) REFERENCES \`customers\` (\`id\`)
) ENGINE=InnoDB AUTO_INCREMENT=1001 DEFAULT CHARSET=utf8mb4;

SELECT IFNULL(c.name, 'guest') AS name,
       GROUP_CONCAT(o.id ORDER BY o.id SEPARATOR ', ') AS order_ids,
       IF(COUNT(*) > 5, 'loyal', 'new') AS segment
FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
WHERE o.created_at > DATE_SUB(NOW(), INTERVAL 30 DAY)
GROUP BY c.name
LIMIT 20, 10;

INSERT INTO customers (id, name) VALUES (1, 'Ada')
ON DUPLICATE KEY UPDATE name = VALUES(name);`;

export default function MysqlToPostgres({ t, c }: ToolProps) {
  const [identity, setIdentity] = useState<"identity" | "serial">("identity");
  const [tinyintBool, setTinyintBool] = useState(true);
  const [jsonb, setJsonb] = useState(true);
  const [lowerIdents, setLowerIdents] = useState(true);
  const [enumCheck, setEnumCheck] = useState(true);
  const convert = useCallback((s: string) => mysqlToPostgres(s, { identity, tinyintBool, jsonb, lowerIdents, enumCheck }), [identity, tinyintBool, jsonb, lowerIdents, enumCheck]);
  return (
    <ConverterUI
      t={t}
      c={c}
      sample={SAMPLE}
      convert={convert}
      outName="postgres.sql"
      controls={
        <>
          <Select
            label={t.autoIncrement}
            size="sm"
            value={identity}
            onChange={(v) => setIdentity(v as "identity" | "serial")}
            options={[
              { value: "identity", label: t.identity },
              { value: "serial", label: "SERIAL" },
            ]}
          />
          <Check label={t.tinyintBool} v={tinyintBool} set={setTinyintBool} />
          <Check label={t.jsonb} v={jsonb} set={setJsonb} />
          <Check label={t.enumCheck} v={enumCheck} set={setEnumCheck} />
          <Check label={t.lowerIdents} v={lowerIdents} set={setLowerIdents} />
        </>
      }
    />
  );
}
