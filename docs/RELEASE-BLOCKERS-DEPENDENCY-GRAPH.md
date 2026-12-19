# DelFlow release blockers — dependency graph

**Plan date:** 2026-11-29  
**Nature:** planning-only dependency visualization. No edge authorizes work, waives a finding, changes a verdict or starts Phase 5.  
**Canonical source:** `docs/PHASE-1-3-RELEASE-READINESS-MATRIX.md` — 36 rows / 35 distinct underlying items.  
**Companions:** `docs/RELEASE-BLOCKERS-OWNER-APPROVAL-PLAN.md`; `docs/RELEASE-BLOCKERS-PACKAGE-TRACEABILITY.md`.

## 1. How to read the graphs

- Solid arrows mean **prerequisite → dependent** or **supporting evidence → qualification**.
- Dotted arrows labelled `primary` mean the canonical row's single primary planning package. They are not new blocker IDs and do not imply secondary dependencies are absent.
- `BLK-24` is an umbrella row. Its four components are shown feeding it; it is not a fifth defect and is not duplicated as a new canonical ID.
- Package labels A–H are planning labels from the owner approval plan. They are not phases and do not authorize implementation.

## 2. Package-level dependency graph

```mermaid
flowchart LR
  A["A — owner decisions<br/>decision record only"]
  B["B — Phase 1 decision-dependent<br/>implementation and documentation"]
  C["C — combined E2E harness<br/>and Phase 2 regression"]
  D["D — Phase 3 qualifications<br/>closure or exclusion"]
  E["E — runtime, repository<br/>and performance readiness"]
  F["F — real SMTP and S3<br/>provider readiness"]
  G["G — consolidated artifacts<br/>and release gates"]
  H["H — independent re-audit<br/>and owner release decision"]

  A --> B
  A --> C
  A --> D
  A --> E
  A --> F
  A --> G
  E --> D
  F --> D
  B --> G
  C --> G
  D --> G
  E --> G
  F --> G
  G --> H

  classDef decision fill:#fff4cc,stroke:#8a6d00,stroke-width:2px;
  classDef local fill:#e8f1ff,stroke:#2f5f96,stroke-width:1.5px;
  classDef infra fill:#e7f7e7,stroke:#3b7a3b,stroke-width:1.5px;
  classDef gate fill:#f4e8ff,stroke:#744a9b,stroke-width:1.5px;
  classDef final fill:#ffe8e8,stroke:#9b3b3b,stroke-width:2px;
  class A decision;
  class B,C,D local;
  class E,F infra;
  class G gate;
  class H final;
```

**Minimum sequence:** A first; then B, C, D-local, E and F where their own prerequisites exist; D's real-SMTP portions wait for F; G runs after individual closures; H runs last. No package is approved by this document.

## 3. Canonical-row dependency graph

```mermaid
flowchart LR
  A["A — decisions"]
  B["B — Phase 1 closure"]
  C["C — E2E harness"]
  D["D — Phase 3 qualifications"]
  E["E — runtime readiness"]
  F["F — external providers"]
  G["G — combined gates"]
  H["H — re-audit and release"]

  subgraph ROWS_A["Package A primary rows — 4"]
    BLK_17["BLK-17 — APV-02 @Exclude decision"]
    BLK_18["BLK-18 — APV-03 throttler decision"]
    BLK_22["BLK-22 — APV-01 login envelope decision"]
    BLK_23["BLK-23 — APV-14 formatting decision"]
  end

  subgraph ROWS_B["Package B primary rows — 3"]
    DOC_01["DOC-01 / F-01 — SRS phase mapping"]
    DOC_02["DOC-02 / F-03 — named reports or mapping"]
    DOC_03["DOC-03 — documentation re-check"]
  end

  subgraph ROWS_C["Package C primary row — 1"]
    E2E["E2E-COMBINED-01 (derived) — harness reset order"]
  end

  subgraph ROWS_D["Package D primary rows — 5"]
    BLK_24["BLK-24 — umbrella Phase 3 gate"]
    CH_04["CH-04 — named DLQ and real failure path"]
    CH_05["CH-05 — real SMTP delivery"]
    SCH_02["SCH-02 — daily digest semantics"]
    DASH_03["DASH-03 — activity ordering"]
  end

  subgraph ROWS_E["Package E primary rows — 6"]
    BLK_10["BLK-10 — Docker and Compose"]
    BLK_11["BLK-11 — production TLS and proxy"]
    BLK_12["BLK-12 — p95 load measurement"]
    BLK_15["BLK-15 — Git history and policy"]
    DB["INFRA-DB-01 (derived) — release database"]
    REDIS["INFRA-REDIS-01 (derived) — release Redis"]
  end

  subgraph ROWS_F["Package F primary rows — 2"]
    BLK_13["BLK-13 — real SMTP provider"]
    BLK_14["BLK-14 — real S3-compatible provider"]
  end

  subgraph ROWS_G["Package G primary row — 1"]
    OAS["OAS-ARCHIVE-01 (derived) — archived contracts"]
  end

  subgraph ROWS_H["Package H primary rows — 14"]
    REL["REL-P1-AUDIT-01 (derived) — inherited audit"]
    BLK_01["BLK-01 — audit correlation"]
    BLK_02["BLK-02 — CSRF fail closed"]
    BLK_03["BLK-03 — auth-policy validation"]
    BLK_04["BLK-04 — fresh OpenAPI refs"]
    BLK_05["BLK-05 — description length"]
    BLK_06["BLK-06 — archived upload owner"]
    BLK_07["BLK-07 — assignee 422"]
    BLK_08["BLK-08 — notification job assertions"]
    BLK_09["BLK-09 — browser harness setup"]
    BLK_16["BLK-16 — dependency advisories"]
    BLK_19["BLK-19 — terminal-failure DLQ"]
    BLK_20["BLK-20 — instants and partial indexes"]
    BLK_21["BLK-21 — domain-free common"]
  end

  BLK_17 -.->|primary| A
  BLK_18 -.->|primary| A
  BLK_22 -.->|primary| A
  BLK_23 -.->|primary| A

  DOC_01 -.->|primary| B
  DOC_02 -.->|primary| B
  DOC_03 -.->|primary| B
  DOC_01 --> DOC_03
  DOC_01 --> REL
  DOC_02 --> REL
  DOC_03 --> REL

  E2E -.->|primary| C

  CH_04 --> BLK_24
  CH_05 --> BLK_24
  SCH_02 --> BLK_24
  DASH_03 --> BLK_24
  BLK_24 -.->|primary| D
  A --> CH_04
  A --> CH_05
  A --> SCH_02
  A --> DASH_03
  E --> CH_04
  F --> CH_04
  F --> CH_05

  BLK_10 -.->|primary| E
  BLK_11 -.->|primary| E
  BLK_12 -.->|primary| E
  BLK_15 -.->|primary| E
  DB -.->|primary| E
  REDIS -.->|primary| E

  BLK_13 -.->|primary| F
  BLK_14 -.->|primary| F

  OAS -.->|primary| G
  A --> OAS
  A --> BLK_23

  REL -.->|primary| H
  BLK_01 -.->|primary| H
  BLK_02 -.->|primary| H
  BLK_03 -.->|primary| H
  BLK_04 -.->|primary| H
  BLK_05 -.->|primary| H
  BLK_06 -.->|primary| H
  BLK_07 -.->|primary| H
  BLK_08 -.->|primary| H
  BLK_09 -.->|primary| H
  BLK_16 -.->|primary| H
  BLK_19 -.->|primary| H
  BLK_20 -.->|primary| H
  BLK_21 -.->|primary| H

  A --> B
  A --> C
  A --> D
  A --> E
  A --> F
  A --> G
  E --> D
  F --> D
  B --> G
  C --> G
  D --> G
  E --> G
  F --> G
  G --> H

  classDef row fill:#f7f7f7,stroke:#777,stroke-width:1px;
  class BLK_17,BLK_18,BLK_22,BLK_23,BLK_24,CH_04,CH_05,SCH_02,DASH_03,BLK_13,BLK_14,BLK_10,BLK_11,BLK_12,BLK_15,DB,REDIS,E2E,OAS,REL row;
```

## 4. Dependency notes that the graph alone should not hide

- `BLK-17`, `BLK-18` and `BLK-22` are decisions before implementation. Their current statuses remain `PENDING — OWNER DECISION` until a dated owner record exists.
- `BLK-23` and `OAS-ARCHIVE-01` need waiver/repair decisions before any file or artifact is changed. The eight inherited formatting files and the three archived OpenAPI snapshots are not modified by this plan.
- `BLK-10`, `BLK-11`, `BLK-12`, `BLK-15`, `INFRA-DB-01` and `INFRA-REDIS-01` are environment gates. Disposable-stack evidence does not close them.
- `BLK-13`, `BLK-14`, `CH-05` and the real SMTP failure path of `CH-04` depend on real provider configuration. No `SMTP_*` or `S3_*` value was printed in the inspected records.
- Phase 4 RPT-10 evidence supports named DLQ behavior for `CH-04` but does not close the real SMTP failure path, rewrite Phase 3 records or supply Phase 3 owner acceptance.
- `E2E-COMBINED-01` is a harness reset-order defect evidenced by PostgreSQL error `23001` on `projects_owner_id_fkey`; focused passing suites do not close the full combined command.
- `REL-P1-AUDIT-01` can change only through independent re-audit and a new owner release decision. No historical audit verdict is relabeled by dependency resolution alone.
- All thirteen `CLOSED — VERIFIED` rows are preserved as regression baselines. Their package H placement is not remediation work.
- Package G and package H do not create acceptance. Release remains `BLOCKED` until the owner explicitly records otherwise.
