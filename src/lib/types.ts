export type Profile = {
  id: string;
  username: string | null;
  discipline: string | null;
  role: "admin" | "contributor";
  status: "invited" | "active" | "revoked";
  created_at: string;
};
export type Contributor = Pick<Profile, "id" | "username" | "discipline">;
export type Submission = {
  id: string;
  contributor_id: string;
  title: string;
  authors: string;
  description: string;
  original_url: string | null;
  pdf_path: string | null;
  created_at: string;
  updated_at: string;
  contributor: { username: string; discipline: string };
};
export type Invitation = {
  id: string;
  email: string;
  auth_user_id: string | null;
  created_at: string;
  accepted_at: string | null;
  delivery_error: string | null;
};
