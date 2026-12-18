import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { formatMinutes, getDayOfWeekIST, getNowIST } from './time.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export async function generateAttendancePDF({
  companyName,
  startDate,
  endDate,
  filterLabel,
  summaryRows,
  detailRows,
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      bufferPages: true,
      info: {
        Title: `${companyName} - Attendance Report (${startDate} to ${endDate})`,
        Author: companyName,
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 72; // 841.89 - 72 = 769.89
    const generatedAt = getNowIST().replace('T', ' ').replace('+05:30', ' IST');

    const drawPageHeader = () => {
      doc.save();
      doc.rect(36, 28, pageWidth, 44).fill('#013220');
      // Vector VAIKUNTHAN geometric V emblem
      doc.roundedRect(46, 36, 28, 28, 5).fill('#065236');
      doc.rect(55, 39, 10, 2).fill('#34D399');
      doc
        .polygon([51, 43], [55.5, 43], [60, 56], [64.5, 43], [69, 43], [61.5, 60], [58.5, 60])
        .fill('#FFFFFF');
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(companyName.toUpperCase(), 82, 37, { width: 390 });
      doc
        .fillColor('#CBD5E1')
        .font('Helvetica')
        .fontSize(9)
        .text('ENTERPRISE ATTENDANCE REGISTER REPORT', 82, 55, { width: 390 });

      doc
        .fillColor('#E2E8F0')
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Period: ${startDate} to ${endDate}`, 470, 38, {
          width: pageWidth - 482,
          align: 'right',
        });
      doc.text(`Generated: ${generatedAt}`, 470, 52, {
        width: pageWidth - 482,
        align: 'right',
      });
      doc.restore();
    };

    const drawTableRow = (y, cols, widths, opts = {}) => {
      const {
        bg = null,
        textColor = '#0F172A',
        bold = false,
        fontSize = 8,
        height = 20,
        aligns = [],
      } = opts;

      if (bg) {
        doc.save();
        doc.rect(36, y, pageWidth, height).fill(bg);
        doc.restore();
      }

      doc.save();
      doc
        .strokeColor('#E2E8F0')
        .lineWidth(0.5)
        .moveTo(36, y + height)
        .lineTo(36 + pageWidth, y + height)
        .stroke();

      doc
        .fillColor(textColor)
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(fontSize);

      let x = 36;
      for (let i = 0; i < cols.length; i++) {
        const w = widths[i];
        const align = aligns[i] || 'left';
        doc.text(String(cols[i] ?? ''), x + 5, y + (height - fontSize) / 2 - 1, {
          width: w - 10,
          align,
          ellipsis: true,
          lineBreak: false,
        });
        x += w;
      }
      doc.restore();
    };

    drawPageHeader();

    // Metadata strip
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Scope: ${filterLabel}   |   Timezone: Asia/Kolkata (IST)   |   Weekly Off: Sunday   |   Policy: Manual Attendance & Flexible Hours (No Salary Calculation)`,
        36,
        82
      );

    // Section 1: Summary Table
    let y = 102;
    doc
      .fillColor('#013220')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('1. Employee Attendance Summary', 36, y);
    y += 18;

    const sumWidths = [62, 145, 105, 52, 52, 52, 58, 62, 52, 129];
    const sumAligns = [
      'left',
      'left',
      'left',
      'right',
      'right',
      'right',
      'right',
      'right',
      'right',
      'right',
    ];
    const sumHeaders = [
      'Code',
      'Employee Name',
      'Department',
      'Present',
      'Absent',
      'Leave',
      'Half Day',
      'Weekly Off',
      'Holiday',
      'Worked Hours',
    ];

    drawTableRow(y, sumHeaders, sumWidths, {
      bg: '#065236',
      textColor: '#FFFFFF',
      bold: true,
      height: 22,
      aligns: sumAligns,
    });
    y += 22;

    if (summaryRows.length === 0) {
      drawTableRow(y, ['No employee records match the selected filters.'], [pageWidth], {
        bg: '#F8FAFC',
        textColor: '#64748B',
        height: 22,
      });
      y += 22;
    } else {
      summaryRows.forEach((row, idx) => {
        if (y > doc.page.height - 70) {
          doc.addPage();
          drawPageHeader();
          y = 90;
          drawTableRow(y, sumHeaders, sumWidths, {
            bg: '#065236',
            textColor: '#FFFFFF',
            bold: true,
            height: 22,
            aligns: sumAligns,
          });
          y += 22;
        }
        drawTableRow(
          y,
          [
            row.employee_code,
            row.full_name,
            row.department,
            row.present,
            row.absent,
            row.leave,
            row.half_day,
            row.weekly_off,
            row.holiday,
            formatMinutes(row.total_worked_minutes),
          ],
          sumWidths,
          {
            bg: idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
            height: 20,
            aligns: sumAligns,
          }
        );
        y += 20;
      });
    }

    // Section 2: Detailed Register
    y += 18;
    if (y > doc.page.height - 110) {
      doc.addPage();
      drawPageHeader();
      y = 90;
    }

    doc
      .fillColor('#013220')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('2. Detailed Attendance Register', 36, y);
    y += 18;

    const detWidths = [74, 42, 62, 138, 86, 56, 56, 72, 183];
    const detAligns = [
      'left',
      'left',
      'left',
      'left',
      'left',
      'center',
      'center',
      'right',
      'left',
    ];
    const detHeaders = [
      'Date',
      'Day',
      'Code',
      'Employee Name',
      'Status',
      'IN (IST)',
      'OUT (IST)',
      'Duration',
      'Remarks',
    ];

    drawTableRow(y, detHeaders, detWidths, {
      bg: '#065236',
      textColor: '#FFFFFF',
      bold: true,
      height: 22,
      aligns: detAligns,
    });
    y += 22;

    if (detailRows.length === 0) {
      drawTableRow(y, ['No attendance entries recorded for the selected period.'], [pageWidth], {
        bg: '#F8FAFC',
        textColor: '#64748B',
        height: 22,
      });
    } else {
      detailRows.forEach((row, idx) => {
        if (y > doc.page.height - 60) {
          doc.addPage();
          drawPageHeader();
          y = 90;
          drawTableRow(y, detHeaders, detWidths, {
            bg: '#065236',
            textColor: '#FFFFFF',
            bold: true,
            height: 22,
            aligns: detAligns,
          });
          y += 22;
        }
        const dayLabel = DAY_NAMES[getDayOfWeekIST(row.attendance_date)] || '';
        drawTableRow(
          y,
          [
            row.attendance_date,
            dayLabel,
            row.employee_code,
            row.full_name,
            row.status,
            row.in_time || '—',
            row.out_time || '—',
            formatMinutes(row.worked_minutes),
            row.remarks || '—',
          ],
          detWidths,
          {
            bg: idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
            height: 19,
            aligns: detAligns,
          }
        );
        y += 19;
      });
    }

    // Page numbers
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `${companyName} — Confidential HRMS Record | Page ${i + 1} of ${range.count}`,
          36,
          doc.page.height - 28,
          { width: pageWidth, align: 'center' }
        );
    }

    doc.end();
  });
}

export async function generateAttendanceExcel({
  companyName,
  startDate,
  endDate,
  filterLabel,
  summaryRows,
  detailRows,
  auditRows,
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = companyName;
  wb.created = new Date();

  const generatedAt = getNowIST().replace('T', ' ').replace('+05:30', ' IST');

  const styleBanner = (sheet, title, colCount) => {
    sheet.mergeCells(1, 1, 1, colCount);
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = `${companyName.toUpperCase()} — ${title}`;
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF013220' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(1).height = 28;

    sheet.mergeCells(2, 1, 2, colCount);
    const metaCell = sheet.getCell(2, 1);
    metaCell.value = `Period: ${startDate} to ${endDate}  |  Scope: ${filterLabel}  |  Timezone: Asia/Kolkata (IST)  |  Generated: ${generatedAt}`;
    metaCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
    metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(2).height = 20;
  };

  const styleHeaderRow = (row) => {
    row.height = 22;
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065236' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF013220' } },
        bottom: { style: 'thin', color: { argb: 'FF013220' } },
        left: { style: 'thin', color: { argb: 'FF03412A' } },
        right: { style: 'thin', color: { argb: 'FF03412A' } },
      };
    });
  };

  const styleDataRow = (row, idx) => {
    row.height = 19;
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  };

  // Sheet 1: Summary
  const sumSheet = wb.addWorksheet('Summary');
  styleBanner(sumSheet, 'ATTENDANCE SUMMARY REPORT', 10);
  const sumHeader = sumSheet.addRow([
    'Employee Code',
    'Employee Name',
    'Department',
    'Present',
    'Absent',
    'Leave',
    'Half Day',
    'Weekly Off',
    'Holiday',
    'Worked Hours',
  ]);
  styleHeaderRow(sumHeader);

  summaryRows.forEach((r, idx) => {
    const row = sumSheet.addRow([
      r.employee_code,
      r.full_name,
      r.department,
      r.present,
      r.absent,
      r.leave,
      r.half_day,
      r.weekly_off,
      r.holiday,
      formatMinutes(r.total_worked_minutes),
    ]);
    styleDataRow(row, idx);
  });

  sumSheet.columns = [
    { width: 15 },
    { width: 24 },
    { width: 20 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 11 },
    { width: 12 },
    { width: 10 },
    { width: 15 },
  ];

  // Sheet 2: Detailed Register
  const detSheet = wb.addWorksheet('Detailed Register');
  styleBanner(detSheet, 'DETAILED ATTENDANCE REGISTER', 10);
  const detHeader = detSheet.addRow([
    'Date',
    'Day',
    'Employee Code',
    'Employee Name',
    'Department',
    'Status',
    'IN Time (IST)',
    'OUT Time (IST)',
    'Worked Duration',
    'Remarks',
  ]);
  styleHeaderRow(detHeader);

  detailRows.forEach((r, idx) => {
    const dayLabel = DAY_NAMES[getDayOfWeekIST(r.attendance_date)] || '';
    const row = detSheet.addRow([
      r.attendance_date,
      dayLabel,
      r.employee_code,
      r.full_name,
      r.department,
      r.status,
      r.in_time || '—',
      r.out_time || '—',
      formatMinutes(r.worked_minutes),
      r.remarks || '',
    ]);
    styleDataRow(row, idx);
  });

  detSheet.columns = [
    { width: 13 },
    { width: 8 },
    { width: 15 },
    { width: 24 },
    { width: 18 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 32 },
  ];

  // Sheet 3: Audit History
  const auditSheet = wb.addWorksheet('Audit History');
  styleBanner(auditSheet, 'ATTENDANCE AUDIT TRAIL', 10);
  const auditHeader = auditSheet.addRow([
    'Changed At (IST)',
    'Attendance Date',
    'Employee Code',
    'Employee Name',
    'Action',
    'Previous Status',
    'New Status',
    'IN -> OUT',
    'Changed By',
    'Reason / Note',
  ]);
  styleHeaderRow(auditHeader);

  auditRows.forEach((a, idx) => {
    const row = auditSheet.addRow([
      a.changed_at.replace('T', ' ').replace('+05:30', ' IST'),
      a.attendance_date,
      a.employee_code,
      a.employee_name,
      a.action,
      a.old_status || '—',
      a.new_status,
      `${a.new_in_time || '—'} / ${a.new_out_time || '—'}`,
      a.changed_by_name,
      a.reason || '',
    ]);
    styleDataRow(row, idx);
  });

  auditSheet.columns = [
    { width: 24 },
    { width: 15 },
    { width: 15 },
    { width: 22 },
    { width: 13 },
    { width: 15 },
    { width: 15 },
    { width: 16 },
    { width: 18 },
    { width: 30 },
  ];

  return wb.xlsx.writeBuffer();
}
