using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Json = System.Collections.Generic.Dictionary<string, object>;

public class FixtureCLI {
  static readonly JavaScriptSerializer Codec = new JavaScriptSerializer();
  static string chat, key;
  static void Send(object message) { Console.WriteLine(Codec.Serialize(message)); }
  static void Ask(int id, string tool, object args) {
    Send(new { id, method="item/tool/call", @params=new {threadId=chat, turnId="fixture-turn", tool, arguments=args} });
  }
  // An offline protocol peer for the real sidebar button and dynamic-tool dispatcher.
  static int AppServer() {
    string line;
    while ((line=Console.ReadLine()) != null) {
      Json msg=Codec.Deserialize<Json>(line);
      if (!msg.ContainsKey("id")) continue;
      object id=msg["id"];
      if (!msg.ContainsKey("method")) {
        Json result=(Json)msg["result"];
        if (!Equals(result["success"],true)) { Console.Error.WriteLine(Codec.Serialize(result)); return 3; }
        if (Convert.ToInt32(id)==7001) {
          Json item=(Json)((System.Collections.IList)result["contentItems"])[0];
          Json page=Codec.Deserialize<Json>((string)item["text"]);
          Ask(7002,"save_paragraph_analysis",new {item_key=key,version=page["version"],revision=page["revision"],
            rows=new[]{new {id=1,title="Fixture tool chain",category="\u6982\u5ff5",action="\u754c\u5b9a\u6298\u53e0\u6982\u5ff5",links=new object[0]}}});
        }
        else if (Convert.ToInt32(id)==7002) {
          Send(new {method="turn/completed",@params=new {threadId=chat,turn=new {id="fixture-turn",status="completed",items=new object[0]}}});
        }
        continue;
      }
      string method=(string)msg["method"];
      Json args=msg.ContainsKey("params")?(Json)msg["params"]:new Json();
      object payload=new {};
      if (method=="thread/start") payload=new {thread=new {id="fixture-chat-"+Guid.NewGuid().ToString("N"),turns=new object[0]}};
      if (method=="thread/read") payload=new {thread=new {id=args["threadId"],turns=new object[0]}};
      if (method=="model/list" || method=="thread/list" || method=="skills/list") payload=new {data=new object[0]};
      if (method=="model/list") payload=new {data=new[]{new {id="fixture-review",model="fixture-review",displayName="Fixture Reviewer",supportedReasoningEfforts=new[]{"medium","high"}}}};
      if (method=="turn/start") payload=new {turn=new {id="fixture-turn",status="inProgress",items=new object[0]}};
      Send(new {id,result=payload});
      if (method=="turn/start") {
        string input=Codec.Serialize(args["input"]);
        Match target=Regex.Match(input,"PDF [^ ]+ ([A-Z0-9]{8})");
        if (target.Success) {
          key=target.Groups[1].Value; chat=(string)args["threadId"];
          Ask(7001,"read_paper_paragraphs",new {item_key=key,start=1,limit=2});
        } else {
          Send(new {method="item/agentMessage/delta",@params=new {threadId=args["threadId"],delta="Fixture discussion"}});
          Send(new {method="turn/completed",@params=new {threadId=args["threadId"],turn=new {id="fixture-turn",status="completed"}}});
        }
      }
    }
    return 0;
  }
  public static int Main(string[] args) {
    Console.InputEncoding=new UTF8Encoding(false);
    Console.OutputEncoding=new UTF8Encoding(false);
    if (args.Length==1 && args[0]=="models") {
      Console.WriteLine("fixture-primary  Fixture Lead\nfixture-node  Fixture Card\nfixture-graph  Fixture Graph");
      return 0;
    }
    if (Array.IndexOf(args,"app-server")>=0) return AppServer();
    bool primary=Array.IndexOf(args,"fixture-primary")>=0;
    int effort=Array.IndexOf(args,"--effort");
    foreach(string feature in new[]{"graph","node"}) {
      if(Array.IndexOf(args,"fixture-"+feature)>=0) {
        if(effort<0 || args[effort+1]!=(feature=="graph"?"high":"low")) return 4;
        primary=true;
      }
    }
    bool review=Array.IndexOf(args,"fixture-review")>=0;
    if (!primary && !review) return 1;
    string prompt=Console.In.ReadToEnd();
    if(!prompt.Contains("Evidence JSON:")) return 2;
    Console.Write(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,primary?"primary.json":"review.json")));
    return 0;
  }
}
