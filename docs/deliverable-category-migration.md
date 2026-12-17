# 프로젝트 산출물 표준 코드 이관

운영 서버에서 배포한 저장소 루트로 이동하고 Node 24와 대상 DB의 DATABASE_URL을 사용한다. 환경변수가 없으면 루트의 .env를 읽는다. 시스템 설정의 산출물 카테고리에서 회사별 표준 목록을 먼저 확인한다. 회사에 속한 사용자 이메일로 회사를 식별하며, 여러 회사에 해당하면 중단한다.

~~~powershell
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io --apply
~~~

첫 명령은 미리보기다. 출력된 파일에서 company와 changes를 확인하고 쓰기 작업을 멈춘 뒤 두 번째 명령으로 적용한다. 적용 시 현재 데이터를 다시 조회한다. 기존 표준 코드, 정확한 분류 경로, 중복 없는 산출물명과 등록된 변환 규칙을 사용한다. 파일, 승인 이력, 원래 이름, 템플릿 버전, 워크플로우 정의와 과거 공통코드는 보존한다. 프로젝트의 deliverables.category만 변경한다. 게시된 워크플로우에 예전 문서 분류가 지정돼 있으면 새 버전에서 표준을 선택한다.

적용 후 첫 명령을 다시 실행한다. pending에 남은 항목은 프로젝트별로 검토한다. 미리보기 JSON 복사본에서 해당 항목의 to에 standards의 코드만 적고 나머지는 비워 둔다. 빈 값은 건너뛴다. 아래 파일명은 실제 경로로 바꾼다.

~~~powershell
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io --review review.json
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io --apply --review review.json
~~~

결과 파일은 사용자 홈에 저장되므로 비공개로 보관한다. 적용 완료 메시지가 나온 백업만 사용하고, 여러 번 적용한 경우 마지막 적용부터 역순으로 복구한다. 대상의 프로젝트, 이름, 수정 시각 또는 코드가 달라졌으면 전체 작업이 중단된다.

~~~powershell
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io --rollback backup.json
node scripts/migrate-deliverable-categories.mjs dean@jsolution.io --apply --rollback backup.json
~~~

## 반복되는 미확정 항목 검토

새 미리보기 파일의 pendingGroups는 원래 분류와 산출물명이 같은 항목을 건수순으로 묶는다. 같은 이름이라도 프로젝트마다 의미가 다를 수 있으므로 pending에서 프로젝트별 내역을 확인한다. 묶음 전체에 동일한 표준을 적용하려면 pendingGroups의 to에 표준 코드를 적는다. 개별 pending의 to에 값이 있으면 그 값이 우선한다. 개별 to가 비어 있으면 그룹 값을 따르므로 일부만 적용하려면 그룹 값을 비우고 개별 행만 작성한다. 이후 위의 --review 명령으로 검토한다. 분류에 맞는 표준이 없으면 양쪽 모두 비워 둔다.
