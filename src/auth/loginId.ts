/** แปลง "ไอดี" ที่ผู้ใช้พิมพ์ เป็นอีเมลภายในที่ใช้ล็อกอินกับ Supabase */
export function idToEmail(input: string): string {
  const v = input.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@stockhub.local`
}
