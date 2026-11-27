import { login, readJson } from "@/lib/server/auth";

export async function POST(request: Request) {
  const data = await readJson(request);
  if (data instanceof Response) return data;
  return login(request, String(data.email ?? ""), String(data.password ?? ""));
}
