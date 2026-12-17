const PLACE_LABEL = { 1: '1-o\'rin', 2: '2-o\'rin', 3: '3-o\'rin' };

export default function Certificate({ student, place, coins, onPrint }) {
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const d = new Date();
  const today = `${d.getDate()}-${MONTHS[d.getMonth()]}, ${d.getFullYear()}`;
  return (
    <div className="certificate-wrap">
      <div className="certificate">
        <div className="cert-corner c1" />
        <div className="cert-corner c2" />
        <div className="cert-header">MUHANDISLIK MAKTABI</div>
        <div className="cert-title">SERTIFIKAT</div>
        <div className="cert-sub">Maktab faoli</div>
        <div className="cert-text">Ushbu sertifikat</div>
        <div className="cert-name">{student.firstName} {student.lastName}</div>
        <div className="cert-text">
          {student.group} guruhi o'quvchisiga faollar jadvalida <b>{PLACE_LABEL[place] || place + '-o\'rin'}</b> ni egallaganligi
          uchun ({coins} tanga) berildi.
        </div>
        <div className="cert-footer">
          <div>
            <div className="cert-line" />
            <div className="cert-small">Direktor</div>
          </div>
          <div className="cert-seal">★</div>
          <div>
            <div className="cert-line" />
            <div className="cert-small">{today}</div>
          </div>
        </div>
      </div>
      {onPrint && (
        <button className="btn primary" onClick={onPrint} style={{ marginTop: 16 }}>
          Chop etish / PDF saqlash
        </button>
      )}
    </div>
  );
}
