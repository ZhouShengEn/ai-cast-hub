// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { docxXmlToText, xlsxXmlToText } from '../../utils/officePreview'

const parse = (xml) => new DOMParser().parseFromString(xml, 'text/xml')
const enc = (s) => new TextEncoder().encode(s)

describe('Office 全文预览解析（docx / xlsx）', () => {
  it('docx：按段落与表格顺序提取完整文字', () => {
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:p><w:t>项目</w:t><w:t>方案</w:t><w:tab/><w:t>v2</w:t></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:t>甲</w:t></w:p></w:tc><w:tc><w:p><w:t>乙</w:t></w:p></w:tc></w:tr></w:tbl>
      <w:p><w:t>结论：通过</w:t></w:p>
    </w:body></w:document>`
    const text = docxXmlToText(parse(xml))
    expect(text).toContain('项目方案\tv2')
    expect(text).toContain('甲  |  乙')
    expect(text).toContain('结论：通过')
  })

  it('xlsx：共享字符串 + 工作表名称与数值行列完整输出', () => {
    const entries = new Map([
      ['xl/sharedStrings.xml', enc('<sst><si><t>姓名</t></si><si><t>张三</t></si></sst>')],
      ['xl/workbook.xml', enc('<workbook><sheets><sheet name="花名册" r:id="rId1"/></sheets></workbook>')],
      ['xl/_rels/workbook.xml.rels', enc('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')],
      ['xl/worksheets/sheet1.xml', enc('<worksheet><sheetData><row><c t="s"><v>0</v></c><c><v>42</v></c></row><row><c t="s"><v>1</v></c><c t="inlineStr"><is><t>在职</t></is></c></row></sheetData></worksheet>')],
    ])
    const text = xlsxXmlToText(entries)
    expect(text).toContain('【花名册】')
    expect(text).toContain('姓名\t42')
    expect(text).toContain('张三\t在职')
  })
})
