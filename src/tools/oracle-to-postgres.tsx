"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { oracleToPostgres } from "./_database/convert";
import { ConverterUI } from "./_database/ConverterUI";

const SAMPLE = `CREATE TABLE EMPLOYEES (
  EMPLOYEE_ID NUMBER(6,0) NOT NULL,
  FIRST_NAME VARCHAR2(20 BYTE),
  LAST_NAME VARCHAR2(25 BYTE) NOT NULL,
  HIRE_DATE DATE DEFAULT SYSDATE NOT NULL,
  SALARY NUMBER(8,2),
  COMMISSION_PCT NUMBER(2,2),
  RESUME CLOB,
  PHOTO BLOB,
  CONSTRAINT EMP_EMP_ID_PK PRIMARY KEY (EMPLOYEE_ID) USING INDEX TABLESPACE USERS ENABLE
) SEGMENT CREATION IMMEDIATE PCTFREE 10 TABLESPACE USERS;

CREATE SEQUENCE EMPLOYEES_SEQ START WITH 207 INCREMENT BY 1 NOCACHE NOCYCLE;

INSERT INTO EMPLOYEES (EMPLOYEE_ID, LAST_NAME) VALUES (EMPLOYEES_SEQ.NEXTVAL, 'King');

SELECT LAST_NAME,
       NVL(COMMISSION_PCT, 0) AS COMMISSION,
       DECODE(DEPARTMENT_ID, 10, 'Admin', 20, 'Marketing', 'Other') AS DEPT,
       ADD_MONTHS(HIRE_DATE, 6) AS REVIEW_DATE
FROM EMPLOYEES
WHERE ROWNUM <= 10 AND SALARY > 5000;

SELECT SYSDATE FROM DUAL;
/`;

export default function OracleToPostgres({ t, c }: ToolProps) {
  const [lowerIdents, setLowerIdents] = useState(true);
  const [sysdate, setSysdate] = useState<"localtimestamp" | "current_timestamp">("localtimestamp");
  const convert = useCallback((s: string) => oracleToPostgres(s, { lowerIdents, sysdate }), [lowerIdents, sysdate]);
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
            label={t.sysdate}
            size="sm"
            value={sysdate}
            onChange={(v) => setSysdate(v as "localtimestamp" | "current_timestamp")}
            options={[
              { value: "localtimestamp", label: "LOCALTIMESTAMP" },
              { value: "current_timestamp", label: "CURRENT_TIMESTAMP" },
            ]}
          />
          <Check label={t.lowerIdents} v={lowerIdents} set={setLowerIdents} />
        </>
      }
    />
  );
}
