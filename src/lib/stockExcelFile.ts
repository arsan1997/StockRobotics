// แปลงเป็นไฟล์ .xlsx จริง — โหลดเฉพาะตอนกดดาวน์โหลด (dynamic import) ไม่ให้หน้าเว็บหนักขึ้น
// ใช้ตัว single-thread: ตัวปกติสร้าง worker จาก blob ซึ่ง CSP ของเว็บ (worker-src 'self') บล็อก
import writeExcelFile from 'write-excel-file/universal-single-thread'
import { buildStockWorkbook, type StockExcelInput } from './stockExcel.ts'

export const stockExcelBlob = (inp: StockExcelInput): Promise<Blob> => writeExcelFile(buildStockWorkbook(inp)).toBlob()
export { stockFileName } from './stockExcel.ts'
