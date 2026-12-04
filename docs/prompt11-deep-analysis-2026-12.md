# Prompt 11 추가 검증 — Farm Copilot (2026-12-04)

## 기준 SHA·날짜·CI

- 2024 팀 종료 commit `ffc2bf5567ff399e08bc3771087287afac82341b`: 2024-07-25 17:06:17 +09:00.
- 2026 비교의 main baseline `d6b744d008eab5e0f39bc3f892fa555aa9af635f`: 2026-11-25 02:56:49 +09:00.
- 작물 선택 뒤 `fetchCropNames()` 재호출 제거: `131ca847977880962ee48e18cacb1b9ca7bcd3c7`, 2026-12-03 01:44:52 +09:00.
- 재현 측정 candidate `76796c2646df495c0e523ef64fa31107321ba310`: 2026-12-03 10:02:56 +09:00. 앞의 2024 비교와 2026 main 대비 비교는 기준과 목적이 다르므로 수치를 합쳐 표현하지 않는다.
- 현재 branch HEAD `50aabce8bf1b5268556ef84fa0ee9df728556103`는 2026-12-03 12:05:13 +09:00의 문서 전용 commit이다. 해당 SHA에 대한 Actions run은 조회되지 않았다. 기존 CI #84는 다른 PR HEAD `94e595d084a3882f6931821b60b23721cb146795`의 실행이므로 현재 HEAD가 CI 통과했다고 쓰지 않는다.

## Chart.js 조사와 async 경합 수정

`SessionDetails.jsx`는 최대 5개 고정 비용 항목을 변환·정렬하고 시계열을 날짜 변환 후 정렬해 `react-chartjs-2`에 전달한다. 같은 세션 내 탭을 바꿀 때 선택한 두 dataset state를 갱신한다. 시계열 길이에 따라 변환량은 늘지만 React Profiler/Chart.js 인스턴스 업데이트 계측과 같은 데이터 반복 측정을 수행하지 못했다. 이 자료만으로 차트 병목이나 memoization 필요성을 확정하지 않아 차트 코드는 바꾸지 않았다.

정적 검토에서 `useSessionDetails`의 session ID 변경 시 이전 요청을 무효화하지 않는 경로를 확인했다. 느린 이전 요청이 최신 session 결과를 덮거나 먼저 끝난 요청이 다른 진행 중 요청보다 전역 로딩을 먼저 끌 수 있었다. sequence guard를 추가해 최신 요청만 화면 상태를 변경하게 하고, counter-backed global loading은 각 요청의 `finally`에서 각각 균형을 맞추도록 수정했다. [경쟁 회귀 테스트](../frontend/src/components/templates/crop/useSessionDetails.test.jsx)는 새 세션 응답을 먼저 해결하고 과거 응답을 나중에 해결한 뒤 최신 결과 유지와 loading 복구를 검증한다.

기존 보존 대상인 untracked `frontend/src/components/templates/exam/useSoilAnalysis.test.js`는 수정·스테이징하지 않았다. 이 테스트는 `setIsLoading`만 mock하지만 실제 hook은 `beginLoading()`을 요구해 API 호출 전에 실패한다. tracked `useSoilAnalysis.loading.test.jsx`는 실제 `LoadingProvider` 계약을 검증한다.

## 실행 결과와 한계

- `npm.cmd test -- --watchAll=false --runTestsByPath src/components/templates/crop/useSessionDetails.test.jsx`: 새 회귀 테스트 1건 통과.
- 기존 3→1 요청 JSON의 재확인과 2024 SHA 날짜 검증을 완료했다. `50aabce`의 CI 성공은 확인하지 못했다.
- 차트 처리 시간·불필요한 update 횟수는 미측정이다. 전체 Jest/Backend/CI는 이번 보완 뒤 다시 실행하지 않았다.
