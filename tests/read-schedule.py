import json, re, sys
from pathlib import Path
import openpyxl
root = Path.home() / "Downloads"
s = openpyxl.load_workbook(sys.argv[1] if len(sys.argv)>1 else root/"lich_hoc_dtu.xlsx").active
codes = (root/"New Text Document.txt").read_text(encoding="utf-8-sig").splitlines()
rows = {}
for row in s["B2:F6"]:
    for cell in row:
        if not cell.value: continue
        for block in cell.value.split("\n\n"):
            title, *lines = block.splitlines()
            fields = dict(x.split(": ",1) for x in lines)
            name = fields["Lớp học"]
            rec = rows.setdefault(name,dict(courseCode=" ".join(name.split()[:2]),courseName=title,className=name,
                weeks=fields["Tuần"],type=fields["Hình thức"],room=fields["Phòng"],campus=fields["Cơ sở"],
                lecturer=fields["Giảng viên"],times=[]))
            rec["times"].append(s.cell(1,cell.column).value.replace("Thứ ","T")+": "+s.cell(cell.row,1).value)
for cell in s["A9:A17"]:
    name, slots, code = re.match(r"(.+?) \[.*?còn (\d+) slot .*Mã ĐK: (\w+)",cell[0].value).groups()
    rows[name].update(slotsLeft=int(slots), regCode=code)
assert len(rows)==9 and sum(len(r["times"]) for r in rows.values())==16
print(json.dumps(dict(codes=codes,rows=list(rows.values()))))
