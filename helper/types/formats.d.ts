// Types shared by the helper's modules. Globals: no import needed.

/** A request from the extension, as parsed. Nothing in it is trusted. */
type Msg = { [name: string]: unknown };
type Op = (msg: Msg) => Record<string, unknown>;
type Ops = Record<string, Op>;

/** owner, repo (both lower case in the database) and the pull request's number. */
type PrKey = [owner: string, repo: string, pr: number];

type SharedField = 'status' | 'seen_id' | 'note' | 'draft' | 'request';
type Held = { v: string | null; at: string; by: 'you' | 'agent' };
type Entry = Partial<Record<SharedField, Held>>;
type Entries = Record<string, Entry>;

/** A review file in format 2 (format/review.schema.json), after review_format.shown. */
type ReviewFinding = {
  id: string; body: string; title: string | null; path: string | null; line: number | null; start_line: number | null;
  side: 'LEFT' | 'RIGHT' | null;
  convention: { title: string; text: string | null; source: string | null; url: string | null } | null;
  comment: Record<string, unknown> | null;
};
type ReviewFile = {
  format: number; id: string; pr: string | null; head_sha: string; created_at: string; state: string; findings: ReviewFinding[] | null;
  verdict: string | null; summary: string | null;
  files: { total: number | null; not_read: { path: string; why: string | null }[] | null } | null;
  [name: string]: unknown;
};

/** A review in the shape the requests work with. */
type ReportFinding = {
  id: string; headline: string; path: string; line: number | null; start_line: number | null;
  convention: string; convention_text: string; convention_url: string;
};
type Report = {
  meta: { owner: string; repo: string; pr: number; head_sha: string; base_sha: string; title: string };
  review_key: string; created_at: string; state: string;
  verdict: { decision: string; counts: Record<string, number> };
  findings: ReportFinding[];
  comments: { finding: string; body: string; path: string; line: number | null; start_line: number | null; side: string; comment: unknown }[];
  summary: { text: string };
  shared: ReviewFile;
  coverage?: { files: { path: string; read: boolean; reason_not_read: string }[]; total?: number };
  left_out?: number;
};

type ReviewRow = {
  id: string; repo: string; pr: number; head_sha: string; created_at: string; state: string; key: string; verdict: string; findings: number;
};
