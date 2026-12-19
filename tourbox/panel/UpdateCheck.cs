// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace Fadester.TourBox {
  internal sealed class UpdateNoStatusException : Exception {
    internal UpdateNoStatusException(string message) : base(message) { }
  }

  internal sealed class UpdateState {
    internal bool Enabled = true;
    internal long LastCheck = 0;
    internal string LatestSeen = "";

    internal static UpdateState Load(string path) {
      var state = new UpdateState();
      try {
        if (String.IsNullOrEmpty(path) || !File.Exists(path)) return state;
        string raw = File.ReadAllText(path, new UTF8Encoding(false));
        var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(raw);
        if (d == null) return state;
        object v;
        if (d.TryGetValue("enabled", out v) && v is bool) state.Enabled = (bool)v;
        if (d.TryGetValue("last_check", out v) && v != null && !(v is bool) && !(v is string)) {
          try { state.LastCheck = Convert.ToInt64(v, CultureInfo.InvariantCulture); } catch { }
        }
        if (d.TryGetValue("latest_seen", out v) && v is string) state.LatestSeen = (string)v;
      } catch {
        return new UpdateState();
      }
      return state;
    }

    internal void Save(string path) {
      try {
        string dir = Path.GetDirectoryName(path);
        if (!String.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        var data = new Dictionary<string, object> {
          { "enabled", Enabled },
          { "last_check", LastCheck },
          { "latest_seen", LatestSeen ?? "" }
        };
        string json = new JavaScriptSerializer().Serialize(data);
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
          File.WriteAllText(tmp, json, new UTF8Encoding(false));
          if (File.Exists(path)) File.Replace(tmp, path, null);
          else File.Move(tmp, path);
        } finally {
          if (File.Exists(tmp)) File.Delete(tmp);
        }
      } catch (IOException e) {
        Entry.Log("update state: " + e.Message);
      } catch (UnauthorizedAccessException e) {
        Entry.Log("update state: " + e.Message);
      }
    }
  }

  internal static class UpdateCheck {
    internal const string ApiUrl = "https://api.github.com/repos/jbrick2070/streamdeck-fadester/releases/latest";
    internal const string PageUrl = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest";
    internal const long IntervalSeconds = 86400;
    internal const long RetrySeconds = 3600;
    internal const int ReplyLimit = 262144;

    static readonly Regex VersionPattern = new Regex(@"^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)\z", RegexOptions.CultureInvariant);
    static readonly Regex CompanionAssetPattern = new Regex(@"^FadesterCompanion_(\d+\.\d+\.\d+)\.0_x64\.msix\z", RegexOptions.CultureInvariant);

    internal static Exception FromWebException(WebException e) {
      if (e == null || e.Response == null) return new UpdateNoStatusException(e == null ? "no response" : e.Message);
      var http = e.Response as HttpWebResponse;
      if (http == null) {
        e.Response.Close();
        return new UpdateNoStatusException(e.Message);
      }
      int code = (int)http.StatusCode;
      http.Close();
      return new Exception("HTTP " + code);
    }

    internal static long StampAfter(long now, Exception e) {
      return e is UpdateNoStatusException ? now - IntervalSeconds + RetrySeconds : now;
    }

    internal static int[] ParseVersion(string text) {
      if (String.IsNullOrEmpty(text)) return null;
      var m = VersionPattern.Match(text);
      if (!m.Success) return null;
      int a, b, c;
      if (!Int32.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out a) || a > 65535) return null;
      if (!Int32.TryParse(m.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out b) || b > 65535) return null;
      if (!Int32.TryParse(m.Groups[3].Value, NumberStyles.None, CultureInfo.InvariantCulture, out c) || c > 65535) return null;
      return new int[] { a, b, c };
    }

    internal static bool IsNewer(string latest, string own) {
      int[] a = ParseVersion(latest);
      int[] b = ParseVersion(own);
      if (a == null || b == null) return false;
      if (a[0] != b[0]) return a[0] > b[0];
      if (a[1] != b[1]) return a[1] > b[1];
      return a[2] > b[2];
    }

    internal static bool Due(long now, long lastCheck) {
      return lastCheck < 0 || now < lastCheck || now - lastCheck >= IntervalSeconds;
    }

    internal static string ReleasedCompanion(string json) {
      if (String.IsNullOrEmpty(json)) return null;
      try {
        var root = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
        if (root == null) return null;
        object assetsObj;
        if (!root.TryGetValue("assets", out assetsObj)) return null;
        var assets = assetsObj as ArrayList;
        if (assets == null) return null;
        foreach (object item in assets) {
          var asset = item as Dictionary<string, object>;
          if (asset == null) continue;
          object nameObj;
          if (!asset.TryGetValue("name", out nameObj)) continue;
          string name = nameObj as string;
          if (String.IsNullOrEmpty(name)) continue;
          var m = CompanionAssetPattern.Match(name);
          if (!m.Success) continue;
          string ver = m.Groups[1].Value;
          if (ParseVersion(ver) != null) return ver;
        }
      } catch {
        return null;
      }
      return null;
    }

    internal static string Fetch(string ownVersion, CancellationToken token) {
      ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
      var req = (HttpWebRequest)WebRequest.Create(ApiUrl);
      req.Method="GET";
      req.AllowAutoRedirect=false;
      req.CookieContainer=null;
      req.UserAgent="fadester-companion/" + (String.IsNullOrEmpty(ownVersion) ? "0.0.0" : ownVersion);
      req.Accept="application/vnd.github+json";
      req.Timeout=10000;
      req.ReadWriteTimeout=5000;

      using (var linked = CancellationTokenSource.CreateLinkedTokenSource(token)) {
        linked.CancelAfter(15000);
        using (linked.Token.Register(delegate { try { req.Abort(); } catch { } })) {
          HttpWebResponse resp;
          try {
            resp = (HttpWebResponse)req.GetResponse();
          } catch (WebException e) {
            throw FromWebException(e);
          }
          using (resp) {
            int code = (int)resp.StatusCode;
            if (code != 200) throw new Exception("HTTP " + code);
            if (resp.ContentLength > ReplyLimit) throw new Exception("reply too large");
            using (var stream = resp.GetResponseStream()) {
              if (stream == null) throw new Exception("no body");
              var ms = new MemoryStream();
              var buf = new byte[8192];
              int total = 0;
              while (true) {
                int toRead = Math.Min(buf.Length, (ReplyLimit + 1) - total);
                int n = stream.Read(buf, 0, toRead);
                if (n <= 0) break;
                total += n;
                if (total > ReplyLimit) throw new Exception("reply too large");
                ms.Write(buf, 0, n);
              }
              string json = new UTF8Encoding(false).GetString(ms.ToArray());
              string version = ReleasedCompanion(json);
              if (version == null) throw new Exception("no Companion version in the reply");
              return version;
            }
          }
        }
      }
    }

    internal static void Test() {
      if (!IsNewer("1.10.0", "1.9.0") || IsNewer("1.9.0", "1.10.0")) throw new Exception("update check: 1.10.0 vs 1.9.0");
      if (IsNewer("1.9.0", "v1.9.0") || IsNewer("v1.9.0", "1.9.0")) throw new Exception("update check: v prefix equality");
      if (!IsNewer("2.0.0", "1.99.99") || IsNewer("1.99.99", "2.0.0")) throw new Exception("update check: 2.0.0 vs 1.99.99");
      string[] bad = new string[] { "1.9", "1.9.0.1", "1.9.0\n", "1.9.0-rc1", "v", "", "01.2.3", "1.65536.0", null };
      foreach (string s in bad) {
        if (ParseVersion(s) != null) throw new Exception("update check: bad version " + (s ?? "null"));
      }
      if (Due(100000, 13601) || !Due(100000, 13600) || !Due(100000, 200000) || !Due(100000, long.MinValue)) throw new Exception("update check: due");

      string sample = "{\"tag_name\":\"v1.8.5\",\"assets\":[{\"name\":\"FadesterCompanion_9.0.0.0_x64.msix.sha256\"},{\"name\":\"FadesterCompanion_1.8.4.0_x64.msix\"}]}";
      if (ReleasedCompanion(sample) != "1.8.4") throw new Exception("update check: asset version");
      if (ReleasedCompanion("{\"tag_name\":\"v1.8.5\",\"assets\":[]}") != null) throw new Exception("update check: no asset");
      if (ReleasedCompanion("{\"assets\":\"x\"}") != null) throw new Exception("update check: assets string");
      if (ReleasedCompanion("{\"assets\":[{\"name\":\"FadesterCompanion_1.8.4.1_x64.msix\"}]}") != null) throw new Exception("update check: non-zero 4th part");
      if (ReleasedCompanion("{\"assets\":[{\"name\":\"FadesterCompanion_01.8.4.0_x64.msix\"}]}") != null) throw new Exception("update check: leading zero");
      if (ReleasedCompanion("{broken") != null) throw new Exception("update check: broken json");

      WebExceptionStatus[] noStatusKinds = new WebExceptionStatus[] {
        WebExceptionStatus.NameResolutionFailure,
        WebExceptionStatus.ConnectFailure,
        WebExceptionStatus.SecureChannelFailure,
        WebExceptionStatus.Timeout
      };
      foreach (WebExceptionStatus kind in noStatusKinds) {
        if (!(FromWebException(new WebException("x", kind)) is UpdateNoStatusException)) throw new Exception("update check: no status " + kind);
      }
      long retryStamp = StampAfter(100000, new UpdateNoStatusException("x"));
      if (retryStamp != 17200 || Due(103599, 17200) || !Due(103600, 17200)) throw new Exception("update check: retry stamp");
      if (StampAfter(100000, new Exception("HTTP 403")) != 100000) throw new Exception("update check: http stamp");

      string dir = Path.Combine(Path.GetTempPath(), "fadester-uc-" + Guid.NewGuid().ToString("N"));
      string file = Path.Combine(dir, "update-check.json");
      try {
        var missing = UpdateState.Load(file);
        if (!missing.Enabled || missing.LastCheck != 0 || missing.LatestSeen != "") throw new Exception("update check: missing defaults");

        var s1 = new UpdateState { Enabled = false, LastCheck = 123456, LatestSeen = "1.9.0" };
        s1.Save(file);
        var loaded1 = UpdateState.Load(file);
        if (loaded1.Enabled || loaded1.LastCheck != 123456 || loaded1.LatestSeen != "1.9.0") throw new Exception("update check: roundtrip 1");

        var s2 = new UpdateState { Enabled = true, LastCheck = 654321, LatestSeen = "2.0.0" };
        s2.Save(file);
        var loaded2 = UpdateState.Load(file);
        if (!loaded2.Enabled || loaded2.LastCheck != 654321 || loaded2.LatestSeen != "2.0.0") throw new Exception("update check: roundtrip 2");
        if (Directory.GetFiles(dir, "*.tmp").Length != 0) throw new Exception("update check: leftover tmp");

        File.WriteAllText(file, "{\"enabled\":\"yes\",\"last_check\":\"x\",\"latest_seen\":5}", new UTF8Encoding(false));
        var badTypes = UpdateState.Load(file);
        if (!badTypes.Enabled || badTypes.LastCheck != 0 || badTypes.LatestSeen != "") throw new Exception("update check: bad field types");

        File.WriteAllText(file, "not json", new UTF8Encoding(false));
        var badJson = UpdateState.Load(file);
        if (!badJson.Enabled || badJson.LastCheck != 0 || badJson.LatestSeen != "") throw new Exception("update check: not json");
      } finally {
        try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { }
      }
    }
  }
}
