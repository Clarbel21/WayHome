export interface SharedCall {
  id: string;
  incidentKey: string;
  kind?: "script";
  status: "ringing" | "answered" | "declined" | "ended";
  answeredAt: number | null;
}
export interface SessionSnapshot {
  id: string;
  revision: number;
  expiresAt: number;
  ended: boolean;
  presenterOnline: boolean;
  phoneOnline: boolean;
  slide: { id: string; title: string; index: number; total: number };
  incident: { key: string | null; active: boolean };
  call: SharedCall | null;
  activity: { id: string; text: string; at: number }[];
}
export interface SessionCredentials {
  id: string;
  token: string;
  service: string;
  role: "presenter" | "phone";
  phoneToken?: string;
}
export interface Projection {
  slide: SessionSnapshot["slide"];
  incident: SessionSnapshot["incident"];
  call: { id: string; incidentKey: string; kind?: "script" } | null;
}
