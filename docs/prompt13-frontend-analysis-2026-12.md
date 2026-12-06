# Prompt 13 프론트엔드 후속 검토 (2026-12-05)

## FC-13A `useSessionDetails` 경합 검토

`frontend/src/components/templates/crop/useSessionDetails.js`는 route session ID로 요청마다 증가하는 sequence ID를 할당한다. effect cleanup은 현재 sequence를 무효화하고, success/error 및 화면 단위 `isFetching` 반영은 최신 ID에만 허용한다. 모든 요청은 `finally`에서 전역 `setIsLoading(false)`를 호출하므로 `LoadingContext`의 counter와 짝이 맞는다. 최신 요청이 끝나도 이전 요청이 아직 진행 중이면 전역 로더가 유지되는 동작은 테스트에서 확인된다.

기존 `useSessionDetails.test.jsx`는 stale success, stale 401, rapid route change, 최신 요청 실패, unmount 후 로그인 이동 억제를 다룬다. 이번 재실행은 **1 suite / 5 tests 통과**다. sequence guard는 요청 결과의 상태 반영을 막을 뿐 실제 HTTP 요청을 취소하지 않는다. 동일 route 재조회 API도 hook에서 공개하지 않는다. 취소·재조회 요구가 확인되지 않아 코드 변경은 하지 않았다.

## FC-13B Chart.js 화면 검토

`SessionDetails.jsx`에서 Chart.js 등록과 option 정의는 component 밖에 있다. bar/line data 객체는 처음 상세 응답이 준비되거나 사용자가 crop tab을 바꿀 때만 재생성된다. 매 일반 render마다 차트 데이터가 새 객체로 바뀌거나 chart component의 강제 `redraw`를 요청하는 코드는 보이지 않았다. `react-chartjs-2`는 차트 instance가 유지되는 동안 data/options 변화에 `update`를 수행하고 unmount 때 `destroy`하는 구현이다.

실제 운영 크기의 chart fixture와 브라우저 trace에서 chart `update`/`destroy` 횟수, main-thread 비용, 애니메이션 영향을 계수하지 않았다. 기존 자료에서 차트가 병목이라고 재현된 증거가 없으므로 memoization이나 instance 관리 코드를 추가하지 않았다. 브라우저 기반 chart profiling은 데이터 규모와 실제 tab interaction을 고정한 후 비용이 관측될 때 재개한다.

기존 crop options API 요청 `3→1`은 이전 fixture 근거와 별도 성과로 유지한다. 이번 Chart 검토의 근거로 합치지 않는다.

## 테스트 및 판정

- 변경 파일 없음.
- `useSessionDetails` 전용 Jest 5/5 통과.
- 기존 PR #2 최신 CI #87은 HEAD `870b9636` 기준 성공이다. 이번 검토는 로컬 source 변경이 없어 새 Farm CI를 만들지 않았다.
- 비동기 상태 경합은 기존 sequence guard와 회귀 테스트로 검증 완료. HTTP 취소 및 동일 route 재조회는 미지원/미검증.
- Chart.js actual browser profiling은 미실행, 비용 개선 성과로 사용하지 않는다.
