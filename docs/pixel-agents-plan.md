# CHZ 오피스에 실제 에이전트 활동을 연결하는 계획

분석 기준은 [Pixel Agents 746663c](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/README.md)와 CHZ_OFFICE b0607ab에 전체 대화 협업 및 로그인 감지 개선을 포함한 로컬 작업본이다. 공개 소스와 설치된 CLI 도움말을 대조했다. 실제 AI 세션 연결과 Windows 호환성은 구현 단계에서 검증한다.

## 첫 시연에서 확인할 장면

대표가 전체 대화에서 “@코비 이 프로젝트의 로그인 처리 위치를 찾아줘”라고 요청한다. 코비가 이동하는 동안 서버는 이미 요청을 접수한다. 파일을 읽었다는 이벤트가 오면 캐릭터 위에는 파일명이, 오른쪽에는 시작 시각과 진행 내용이 뜬다. 코비를 클릭하면 해당 요청의 대화와 활동 기록이 열린다. 화면을 새로 열어도 같은 작업이 보인다. “그 파일에 어떤 예외 처리가 있어?”라고 물으면 같은 프로젝트의 같은 세션에서 이어진다. 실패하거나 승인이 필요하면 캐릭터와 대화 목록 양쪽에 표시된다.

## 소스 대조

각 행의 링크는 분석한 버전의 실제 코드다. 우선순위는 아래 단계와 연결된다.

| Pixel Agents 구현 | CHZ 오피스의 현재 동작과 차이 | 적용 |
|---|---|---|
| [제공자 등록](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/providers/index.ts) · [Claude 로그인](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/providers/hook/claude/claudeSignIn.ts) | Pixel Agents의 기본 제공자는 Claude 하나다. CHZ는 여러 CLI를 감지하고 만료를 표시하지만 실제 세션 시작 가능 여부는 별도 검증하지 않는다. | 1 |
| [세션 라우팅](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/sessionRouter.ts) · [이전 대화](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/conversations.ts) | server/cli.ts는 임시 디렉터리에서 요청마다 실행한다. Codex는 --ephemeral, Claude는 --no-session-persistence를 쓴다. src/agents/history.ts의 탭별 기록과 server/chat.ts의 최근 6개 메시지는 CLI 세션을 복구하지 않는다. | 1 |
| [실행 이벤트](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/hookEventHandler.ts) · [도구 이름 변환](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/providers/hook/claude/claude.ts) · [재접속](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/agentActivityResend.ts) | src/agents/team.ts는 책상 도착 후 work()를 호출하고 최소 1.9초를 기다린다. 최종 응답은 받지만 파일 읽기, 명령 실행, 권한 요청이 구분되지 않는다. | 1–2 |
| [터미널](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/terminal/ptySessionManager.ts) · [외부 세션](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/sessionRouter.ts) | CHZ에는 세션별 터미널과 외부에서 켠 Claude 세션을 선택해 연결하는 기능이 없다. 외부 세션이 발견돼도 어느 팀원의 것인지는 사용자가 지정해야 한다. | 2·4 |
| [워크트리 검사와 보존](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/worktreeRetire.ts) | server/worktree.ts는 이미 팀원별 브랜치, 지정 파일 수정, diff와 재검증을 제공한다. AI는 텍스트를 반환하고 서버가 편집을 적용한다. 실행 중인 AI의 다중 파일 작업 및 종료 후 보존 관리가 빠져 있다. | 2 |
| [메시지 전송](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/mcp/messaging.ts) · [도우미 호출](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/mcp/tools/launchAgent.ts) · [권한](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/mcp/toolGroups.ts) | src/agents/collaboration.ts는 초대된 팀원들의 발언 순서를 조정하고 진행자가 취합한다. 별도 실행 중인 팀원에게 질문을 전달하고 답을 기다리거나 일을 새로 만드는 기능이 없다. | 3 |
| [방문](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/visits.ts) · [메시지 연출](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/messageShow.ts) · [하위 에이전트](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/subagentWatch.ts) | 기존 동물과 휴게실, 책상은 유지한다. 동료를 찾아가는 동작, 수신 확인, 임시 도우미와 부모 작업의 연결을 추가한다. | 3 |
| [사용량](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/usageLimits.ts) · [문맥 사용량](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/contextUsage.ts) · [연결 복구](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/server/src/autoResume.ts) | 남은 문맥과 계정 한도, 응답 중단 원인의 구분이 부족하다. 받지 못한 수치는 ‘정보 없음’으로 표시하고 자동 재시도는 보류한다. | 4 |

## 구현 순서와 완료 조건

### 1. 한 팀원의 실제 세션과 화면을 먼저 연결

- server/runtime에 제공자별 시작·이어가기·중지·이벤트 변환을 분리한다. 기존 일반 대화와 모의 응답은 유지한다. 팀원 관리에서 설치, 인증, 세션 연결, 마지막 실제 응답을 따로 표시한다. 비용이 발생하는 연결 테스트는 사용자가 선택한다.
- 이 PC에서 로그인 확인이 된 Codex로 먼저 검증한다. [Codex App Server](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md)의 로컬 표준 입출력으로 thread/start, thread/resume, turn/start와 중단을 시험한다. 설치 버전에서 실험 기능이므로 지원 범위를 확인하고 실패 시 사유를 표시한다. [Claude Code CLI](https://code.claude.com/docs/en/cli-reference)는 재로그인 후 stream-json과 --resume을 검증한다. 둘 다 처음에는 읽기만 허용한다.
- 프로젝트·고정 팀원 ID·서비스·공개 범위별로 세션을 구분한다. 전체 대화는 협업 건별로 분리한다. 개인 대화, 다른 프로젝트, 교체 전 직원의 세션이 섞이지 않도록 한다. 실제 서비스의 세션 ID와 개별 요청 ID를 구분한다.
- 서버를 작업 상태의 기준으로 삼는다. 기존 POST 경로로 요청을 받고 로컬 전용 이벤트 스트림으로 진행 상황을 전달한다. 기존 출처 검사를 유지하고 세션별 접근을 제한한다. 순번으로 중복을 제거하고 연결 시 최신 상태와 이후 이벤트를 전달한다. .office 아래에 복구용 식별자와 요약만 보관하고 인증 정보와 원본 터미널 출력은 저장하지 않는다.
- src/agents/team.ts에서 이동과 요청 시작을 분리한다. src/ui/talk.ts와 오른쪽 패널, 2D 및 3D 캐릭터가 같은 상태를 읽는다. ‘다음 호출 중지’와 ‘현재 작업 중단’을 구분한다. 실패 시 모의 성공으로 바꾸지 않는다.

**완료 조건** 두 번의 질문이 같은 세션에서 이어진다. 새로고침해도 요청이 중복되지 않는다. 이동 도중 응답이 끝나도 작업 중으로 돌아가지 않는다. CLI 종료, 로그인 만료, 사용자 취소가 구별된다. 서버 재시작 시 실제 실행을 확인할 수 없으면 ‘연결 끊김’으로 표시한다.

### 2. 작업 공간과 승인 연결

- 전용 워크트리 검증 후 해당 폴더에서 세션을 시작한다. 기존 단일 파일 편집과 별개로 사용자가 선택한 개발 작업에만 쓰기 권한을 연다. 일반 대화에서는 읽기 범위를 유지한다.
- 오른쪽 패널에 활동, 파일 변경, 테스트, 승인 요청을 모은다. 읽기 전용 활동 기록을 먼저 제공하고 직접 입력하는 터미널은 별도 권한으로 둔다. 결과물 승인과 실행 권한 승인은 분리한다.
- 종료 시 변경 파일과 커밋을 검사한다. 초기 버전은 작업 공간을 자동 삭제하지 않는다. 사용자에게 보존 상태와 재개 방법을 보여준다.

**완료 조건** 두 직원이 독립된 브랜치에서 일하고 메인 작업 폴더가 유지된다. 거절한 명령은 실행되지 않는다. 중단 후 변경 사항을 열어 보고 다시 테스트할 수 있다.

### 3. 전체 대화에서 실제 업무 위임

- 기존 순차 토론은 유지하고 ‘업무 위임’을 추가한다. 서버에서 팀원 상태 조회, 질문 전송, 하위 업무 생성, 결과 회신만 우선 제공한다. 먼저 내부 기능으로 검증하고 필요하면 MCP 도구로 노출한다.
- 발신자, 수신자, 상위 업무, 전달 상태, 결과물 링크를 기록한다. 초대 범위 밖 호출은 대표 승인을 받는다. 원문을 터미널에 자동 입력하거나 대화에 등장한 @문자만으로 실행 권한을 주지 않는다.
- 초기 제안은 위임 깊이 1단계, 동시 실행 2명이다. 같은 요청의 재전송을 차단하고 중지 시 대기 중인 작업도 취소한다. 전달 확인 후 방문 애니메이션을 재생한다. 이동은 실제 메시지 전달을 지연시키지 않는다.

**완료 조건** 모모가 코비에게 조사를 요청하면 코비의 별도 세션이 실행된다. 코비가 질문하고 모모가 회신할 수 있다. 완료된 산출물만 대표실에 한 번 제출한다. 실패나 미회신은 남은 업무로 표시한다.

### 4. 확장 기능

선택한 프로젝트의 외부 Claude 세션 감지, 동의 기반 훅 설치·해제, 사용량과 문맥 표시, 하위 에이전트 시각화, 파일 첨부와 터미널을 순차 검토한다. 외부 Codex 데스크톱 세션 연결 가능성은 별도로 검증한다. 사무실 배치 편집기, 의상 편집, 라디오, 모바일 원격 접속은 후순위다.

## 검증과 도입 범위

테스트용 이벤트로 순서 역전, 중복, 재접속, 개인 대화 격리, 권한 거절, 순환 위임을 자동 검증한다. 이후 Windows에서 Codex와 Claude 각각 하나의 실제 프로젝트로 세션 재개와 중단을 확인한다. 실제 실행 검증을 통과한 기능만 해당 서비스에 표시한다.

Pixel Agents의 [MIT 라이선스](https://github.com/pixel-agents-hq/pixel-agents/blob/746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc/LICENSE)를 확인했다. 이번 계획은 동작과 설계를 참고한다. 향후 소스를 가져올 경우 저작권 및 허가 문구를 유지하고 외부 아트는 별도 이용 조건을 확인한다.
