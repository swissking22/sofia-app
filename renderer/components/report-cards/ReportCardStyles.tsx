/** Global print/layout styles for OfficialReportCard (view + setup preview). */
export function ReportCardStyles() {
  return (
    <style jsx global>{`
      .rc-doc {
        font-family: "Times New Roman", Times, "Liberation Serif", serif;
        font-size: 8.5pt;
        color: #111;
        line-height: 1.15;
      }
      .rc-gov-header {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        gap: 7px;
        align-items: start;
        border-bottom: 1.5px solid #111;
        padding-bottom: 5px;
      }
      .rc-gov-col {
        font-size: 8.5pt;
        line-height: 1.25;
      }
      .rc-gov-left {
        text-align: left;
      }
      .rc-gov-right {
        text-align: right;
      }
      .rc-gov-strong {
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.02em;
        margin: 0 0 2px;
        font-size: 8.5pt;
      }
      .rc-gov-school {
        margin: 4px 0 2px;
        font-weight: 700;
        text-transform: uppercase;
        font-size: 8.5pt;
      }
      .rc-gov-contact {
        margin: 0;
        font-size: 8pt;
        color: #333;
      }
      .rc-gov-motto {
        margin: 4px 0 0;
        font-style: italic;
        font-size: 8.5pt;
      }
      .rc-gov-logo {
        width: 54px;
        height: 54px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .rc-gov-logo img {
        max-width: 54px;
        max-height: 54px;
        object-fit: contain;
      }
      .rc-logo-fallback {
        width: 48px;
        height: 48px;
        border: 1.5px solid #111;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 18pt;
      }
      .rc-title-block {
        text-align: center;
        margin: 6px 0 5px;
      }
      .rc-title-en {
        margin: 0;
        font-size: 11pt;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .rc-title-fr {
        margin: 2px 0 0;
        font-size: 8pt;
        font-style: italic;
      }
      .rc-period {
        margin: 1px 0 0;
        font-size: 8.5pt;
      }
      .rc-student-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        margin: 5px 0 6px;
        font-size: 8.5pt;
      }
      .rc-student-col p {
        margin: 0 0 3px;
      }
      .rc-student-col-right {
        text-align: right;
      }
      .rc-label {
        font-weight: 600;
      }
      .rc-sex {
        margin-left: 10px;
      }
      .rc-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 8pt;
      }
      .rc-results {
        margin-top: 4px;
      }
      .rc-results table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
      }
      .rc-results th,
      .rc-results td {
        border: 1px solid #222;
        padding: 2px 3px;
        vertical-align: middle;
      }
      .rc-results thead th {
        font-size: 7.5pt;
        text-transform: uppercase;
        letter-spacing: 0.02em;
        background: #f3f3f3;
        text-align: center;
        font-weight: 700;
      }
      .rc-col-subject {
        text-align: left !important;
        width: 24%;
      }
      .rc-col-mk {
        width: 9%;
      }
      .rc-col-num {
        width: 8%;
      }
      .rc-col-grade {
        width: 7%;
      }
      .rc-col-pos {
        width: 6%;
      }
      .rc-col-remark {
        width: 14%;
        text-align: left !important;
      }
      .rc-subject-cell {
        text-align: left;
      }
      .rc-subject-name {
        display: block;
        font-weight: 700;
        font-size: 8pt;
        overflow-wrap: anywhere;
      }
      .rc-teacher-name {
        display: block;
        font-size: 7.5pt;
        font-style: italic;
        color: #333;
      }
      .rc-mk-cell {
        padding: 0 !important;
      }
      .rc-mk-stack {
        display: flex;
        flex-direction: column;
      }
      .rc-mk-row {
        text-align: center;
        font-variant-numeric: tabular-nums;
        font-size: 8pt;
        padding: 1px 2px;
        line-height: 1.1;
      }
      .rc-mk-row + .rc-mk-row {
        border-top: 1px solid #222;
      }
      .rc-num {
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
      .rc-center {
        text-align: center;
        font-weight: 600;
      }
      .rc-strong {
        font-weight: 700;
      }
      .rc-remark {
        font-size: 8pt;
        text-align: left;
      }
      .rc-empty {
        text-align: center;
        padding: 12px !important;
        color: #555;
      }
      .rc-totals-row td {
        background: #f7f7f7;
        font-size: 8pt;
      }
      .rc-totals-label {
        text-align: right;
        font-weight: 700;
        text-transform: uppercase;
        font-size: 8pt;
      }
      .rc-compact-summary {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 22px;
        margin-top: 6px;
        padding: 5px 7px;
        border: 1.5px solid #222;
        font-size: 8.5pt;
        font-weight: 700;
      }
      .rc-compact-summary span { font-weight: 700; }
      .rc-compact-summary strong { font-weight: 800; }
      .rc-principal-sign {
        margin-top: 8px;
        text-align: center;
      }
      .rc-sign-label {
        margin: 0;
        font-size: 8pt;
        font-weight: 700;
        text-transform: uppercase;
      }
      .rc-sign-name {
        margin: 4px 0 0;
        font-size: 8pt;
      }
      .rc-sign-area {
        margin: 4px auto 0;
        min-height: 38px;
        max-width: 280px;
        border: 1px dashed #666;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 6px;
      }
      .rc-sign-area-center {
        justify-content: center;
      }
      .rc-sign-img {
        max-height: 32px;
        max-width: 120px;
        object-fit: contain;
      }
      .rc-stamp-img {
        max-height: 38px;
        max-width: 56px;
        object-fit: contain;
      }
      .rc-sign-line,
      .rc-sign-date {
        margin: 4px 0 0;
        font-size: 8pt;
      }
      .rc-footer-bar {
        margin-top: 7px;
        border-top: 1px solid #222;
        padding-top: 4px;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 16px;
      }
      .rc-footer-meta {
        text-align: left;
        font-size: 8.5pt;
        color: #333;
      }
      .rc-footer-name {
        margin: 0;
        font-weight: 700;
        font-size: 9pt;
        color: #111;
      }
      .rc-footer-id {
        margin: 2px 0 0;
      }
      .rc-footer-note {
        margin: 3px 0 0;
        color: #555;
      }
      .rc-footer-date {
        margin: 2px 0 0;
        color: #333;
        font-size: 8pt;
        font-weight: 700;
      }
      .rc-generated {
        margin: 4px 0 0;
        color: #777;
        font-size: 7.5pt;
      }
      .rc-footer-qr {
        text-align: center;
        flex-shrink: 0;
      }
      .rc-footer-qr img {
        width: 48px;
        height: 48px;
        display: block;
      }
      .rc-qr-placeholder {
        width: 48px;
        height: 48px;
        border: 1px dashed #888;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 8pt;
        color: #888;
      }
      .rc-qr-caption {
        margin: 2px 0 0;
        font-size: 7pt;
        color: #555;
      }

      @page {
        size: A4 portrait;
        margin: 7mm;
      }
      .rc-print-page { break-after: page; page-break-after: always; break-inside: avoid; page-break-inside: avoid; }
      .rc-print-page:last-child { break-after: auto; page-break-after: auto; }
      @media print {
        html,
        body,
        #__next {
          background: white !important;
          height: auto !important;
          overflow: visible !important;
        }
        .rc-doc {
          font-size: 8pt !important;
          line-height: 1.08 !important;
          break-inside: avoid;
          page-break-inside: avoid;
        }
        .rc-preview {
          max-width: none !important;
          box-shadow: none !important;
          padding: 0 !important;
        }
        .rc-results thead {
          display: table-header-group;
        }
        .rc-gov-header,
        .rc-principal-sign,
        .rc-footer-bar,
        .rc-compact-summary,
        .rc-results tr {
          break-inside: avoid;
        }
      }
    `}</style>
  );
}
